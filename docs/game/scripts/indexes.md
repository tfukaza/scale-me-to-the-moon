# Index updates

## Design challenge

A driver moves during a disconnect. Compare a late consumer with one that resumes. Can the same feed replay a repeated crawl without writing the same version twice?

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Mooncab riders use search to find nearby drivers and pickup guides. Recover updates that arrived during a disconnect and avoid writing the same page twice.

A driver moved while search was offline. Try keeping more history without changing where the reader resumes. Did the new position arrive? Then decide whether two crawls of one version require two writes.

## Goal 1 · A ride from the station

You run search at Mooncab, a ride booking app. A rider looking for a car at the station sees a driver who has already left. The driver’s phone sent the new position. Why is the map behind?

Node.js appends each position to a history of updates, a **log** kept by Apache Kafka. A reader copies positions into Elasticsearch, a searchable **index** that lets riders find nearby cars quickly.

The reader disconnects from Kafka at 1 s and reconnects at 8 s. Drivers keep sending updates. An **offset** is a position in the log. A version counts changes to one driver.

Example log · one driver

| Offset | Time | Driver | Version |
| --- | --- | --- | --- |
| 0 | 0 s | A | 1 |
| 1 | 4 s | A | 2 |

The reader saw the first position before the outage. Where should it resume to catch the move?

By **12 s**, the index must show version 2 for driver A. Check **Latest indexed version** and look for the missing update in Consumer deliveries.

On this board, **Latest offset** starts at the end on every reconnect. It skips old traffic, which suits a live display if another position will arrive soon. Here the driver stops sending updates.

**Committed offset** resumes at the saved next position. Reading missed updates costs work and depends on Kafka still keeping them. These are the app’s restart policies.

Kafka still has the move. Where does the reader start when it reconnects?

## Goal 2 · Two visits to one page

Mooncab is adding a search box to its travel guide. Riders want to find the Moon Street pickup point. A **crawler** follows links and sends each page it finds to the indexing team.

Two links lead to the same guide page. Both visits reach Kafka while the Elasticsearch reader is offline from 1 s to 13 s. Kafka keeps records for a limited time, called **retention**. Keeping more history uses more disk. Even a saved offset cannot recover an expired record.

The publisher assigns a new version when the text changes. The crawler includes that number with each page address.

Incoming updates · travel guide

| Time | Path | Version |
| --- | --- | --- |
| 2 s | /moon | 1 |
| 4 s | /moon | 1 |

The log contains two events. How many different page versions did the crawler find?

By **15 s**, make /moon searchable with one distinct page indexed and at most one index write.

Rewriting the same page can leave the right final text but still use two writes. Checking the stored version costs a comparison and can spare that work. This is **deduplication**.

Compare **Consumer deliveries** with **Index writes**. Which should count visits, and which should count changes?

How should the reader resume, and what should it do with the second copy of version 1?

## What you learned

A saved position tells the indexer where to resume. It only helps if the log still holds the missed updates. A repeated update must also be safe to apply. Check both how far the index trails the feed and what readers see after recovery.

## Review notes

Replaying work can repeat an effect. Change first trial.
