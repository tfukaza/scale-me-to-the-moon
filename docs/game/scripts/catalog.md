# Catalog launch

*New Grad*

Orbit Supply puts 1,600 products on sale tomorrow. Keep product pages fast for the launch crowd, then survive a flash sale where every shopper taps at once.

Compare a larger primary with limiting simultaneous work. More connections can move the wait into the database.

## Goal 1 · Your first launch

You’re a backend engineer at Orbit Supply, an online shop for stargazers. Maya opens a telescope page to check the price before this weekend’s meteor shower.

Her request travels through Public fiber to the shop’s web app, running on **Node.js**. The app asks a separate **PostgreSQL** database server for the latest price.

Maya’s telescope has the **primary key** 42. Node.js sends a question, called a **query**, in the database language **SQL**.

Example product row and SQL lookup

```
id: 42, price: 89

SELECT price FROM products
WHERE id = 42
```

SELECT says which field to return. WHERE picks the matching product. Maya sees $89. When a merchant changes the price, the same lookup should return the new amount.

Tomorrow the shop will promote all 1,600 products. Merchants will still be adjusting prices as shoppers arrive.

One lookup is quick. But if the app sends lookups faster than PostgreSQL answers them, Maya has to wait behind other shoppers. That line of unfinished work is a **queue**.

Return at least 95% of pages within 200 ms for $52/hr or less.

Both merchants need **read-your-writes** consistency. They must see their own new prices immediately after saving.

| Queries received | Queries completed | Still waiting or running |
| --- | --- | --- |
| 100 | 40 | 60 |
| 100 | 100 | 0 |

Start with an empty system. If another 100 arrive each second, which database keeps up? The number of queries completed per second is **throughput**. Which queue leaves more of Maya’s 200 ms for the trip back?

Before buying more capacity, find out which machine makes Maya wait.

**Measure** replays the same launch traffic each time so you can compare designs fairly.

On the starter board, fewer than 1 in 100 shoppers get their page within 200 ms. Compare that baseline with the on-time percentage in your result.

The slowest step sets the pace for the whole path. That step is the **bottleneck**.

On this board, the line forms at PostgreSQL. Which upgrade would help it finish more queries each second?

There are a few common ways to take load off a busy database. The right one depends on what the traffic looks like.

- Give PostgreSQL more CPU to process more lookups per second and shorten the queue
- No code changes and nothing new to operate

- Each size step adds $12/hr to the bill
- One machine can only grow so far, so this buys time rather than unlimited room

- Redis can keep a quick copy of a recent lookup, called a **cache** entry. This helps when many shoppers open the same few pages. This launch spreads shoppers across 1,600 products, so the page someone wants is rarely already cached
- A bigger Node.js server does not help, because requests are not waiting there
- Read replicas, copies of the database that share the reads, work well but add machines to run. Save them for when one machine is not enough

## Goal 2 · A notification at noon

Orbit Supply’s launch is over. Maya is still watching the price of that telescope. At noon the shop will send a discount alert to everyone following a product.

The catalog handled launch day with PostgreSQL at 2×. That database is already on your board. This time shoppers will tap their alerts together.

Every alert opens a product page. To look up its price, Node.js borrows a **connection**, a channel to PostgreSQL. It returns the connection when the query finishes. A set of reusable connections is a **pool**.

This shop runs two copies of the app with ten connections each. During the rush, up to twenty queries can run together. That overlap is called **concurrency**.

Return at least 95% of product pages within 200 ms. Both merchants must see their new prices after saving. The shop can spend up to $50/hr.

The database has only so much processing power. Could Maya get her page sooner if some queries waited their turn?

Imagine both copies of the app sharing one pool. Here is where the first twenty lookups would start.

| Pool limit | At PostgreSQL | Waiting |
| --- | --- | --- |
| 20 | 20 | 0 |
| 10 | 10 | 10 |

A low limit can leave the database idle. A high one can make queries compete for processing time and slow them all down. Measure the direct route first. How many pages arrive on time?

Another database upgrade would take the $40/hr setup to $52/hr, over budget. Could the two apps share a limit instead?

For $3/hr, **PgBouncer** can sit between Node.js and PostgreSQL and share one pool across both apps. Here each lookup borrows a connection for one unit of work, a **transaction**. The next shopper can use it as soon as that work finishes.

**Server connections** limits how many lookups can use PostgreSQL at once. Start at 20 to see what adding PgBouncer alone changes.

**Wait timeout** sets how long a lookup may wait for a connection. A short timeout frees callers sooner but can return an error. Leave it unchanged so we can isolate the effect of pool size. A late page still misses the 200 ms target.

The default limit of 20 leaves the same competition for CPU time as the direct route.

PostgreSQL at 2× runs about 10 busy connections at full speed. Try a limit of 10 and compare the share of pages that arrive on time. A short wait in PgBouncer can save Maya a longer wait in PostgreSQL.

## What you learned

At launch, the database received work faster than it could finish it. More capacity cost the shop money each hour but helped it clear that queue.

During the flash sale, letting every lookup run at once made them compete for processing time. A smaller **connection pool** made some shoppers wait briefly so more pages could finish on time. Set it too low and the database sits idle.

## Review notes

Working web app and database. Retain puzzle.
