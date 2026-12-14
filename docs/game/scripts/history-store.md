# Activity history

*Junior*

Find the latest events in a growing account history, even across month boundaries.

Jo asks for ten recent events. Compare records examined and partitions visited when the ten cross a month boundary.

## Goal 1 · Was that my login?

You run account history at Northstar Mail. Jo gets a sign-in alert and opens Recent activity. She wants to see her ten latest events while other customers do the same.

Every event has a unique ID. That makes it easy to fetch one known event. Jo has no idea which event numbers belong to her. The service has to search across users.

When the support team needs to join logins to account details or investigate new questions, PostgreSQL is a good starting point. An index on account and time can also find Jo’s latest ten.

Northstar now records sign-ins from millions of devices. Most requests ask the same question about one account. The team wants to spread those incoming writes across machines without splitting every account across the whole fleet.

The team chose **Cassandra**, a wide-column database that stores rows in groups called partitions. Its **partition key** groups rows and determines which machines hold the group. Different accounts can write in parallel when the key spreads them out.

The cost is planning the table around a question. Looking up every login from one device across accounts may need a second table and a second write per login. Here one Cassandra building stands for the cluster. We measure rows and partitions visited.

Return at least 95% correct within 200 ms.

Measure the installed design first. Check Storage work per request in the results.

| Request | Detail |
| --- | --- |
| Known | Account number |
| Unknown | Event IDs |

What work does the current design do to answer this request?

Jo supplies an account number. Which layout lets the service go straight to her group?

Keep one account together

```
partition Jo → login, edit, logout…
partition Bo → edit, login…
```

Event spreads writes across many keys. User gives one lookup for Jo’s history. User + month splits that history again, which can mean extra lookups.

## Goal 2 · The frequent traveler

Jo now uses Northstar Mail on three devices. Her partition has 90 events. Even after finding Jo, the service sorts all 90 to display ten.

Event IDs come from different devices. Their order tells us nothing about time. Can we arrange the rows when they arrive instead?

| Request | Detail |
| --- | --- |
| Stored | 90 events |
| Requested | Latest ten |

What work does the current design do to answer this request?

A **clustering column** determines row order within a Cassandra partition. First group by user, then put recent times first.

Order inside a partition

```
PRIMARY KEY ((user_id), event_time, event_id)
WITH CLUSTERING ORDER BY
(event_time DESC, event_id ASC)
```

The ID breaks ties. Now the service can stop after ten rows. Looking up an arbitrary event by ID alone is harder with this layout.

## Goal 3 · A year of history

Northstar Mail keeps 365 events for Jo. One busy account now occupies an ever-growing partition. The team sets a limit of 30 events per partition for this replay.

Jo still wants ten events. This exercise uses 30-day months and one event per account per day. Five recent events belong to this month and five to last month.

Return at least 95% correct within 200 ms. Keep each partition at 30 events or fewer.

| Request | Detail |
| --- | --- |
| This month | Five events |
| Last month | Five more needed |

What work does the current design do to answer this request?

A **time bucket** adds a period to the key. Node.js reads the current month and goes back only if it needs more.

Bound the group

```
PRIMARY KEY ((user_id, activity_month),
             event_time, event_id)
```

Smaller partitions cost a second visit at the boundary. A busier service might need shorter buckets.

## What you learned

Cassandra suits many independent streams of writes with predictable reads. Grouping by account and month bounded each group, but Jo’s latest ten sometimes needed two reads. For changing reports across accounts, SQL joins can save you from maintaining a table for each question.

## Review notes

Follow a user query across a month boundary. Retain puzzle.
