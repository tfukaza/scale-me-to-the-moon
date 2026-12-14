# Tiny Orbit Search · Part 2 — The unexpected query

*New Grad*

Jo needs Japanese-language comedies for the festival. Search Tiny Orbit’s trailer catalog without a code or studio name.

Jo used to have the ticket code. Now she has a language and genre. Compare matches with records fetched before adding an index.

## Goal 1 · The festival needs a shortlist

Jo usually finds a trailer by scanning its ticket or opening Studio 29’s list of short links. Now the festival wants her to pick Japanese-language comedies from every studio. She has no codes to look up.

Tiny Orbit keeps a separate catalog of trailers behind those links. Each entry has a trailer ID, a language and a genre. Can Jo get her shortlist before the program goes to print?

Editors already browse by language or genre. Each has its own **index**, a list of matching trailer IDs. How much work will it take to use both conditions together?

For this test PostgreSQL and DynamoDB each have the same 1,000 catalog entries and the same two indexes. We can switch the catalog search on Node.js without changing the ticket service.

Each index points to trailer IDs. Follow the numbers that appear in both lists.

A small example

| Index | Trailer IDs |
| --- | --- |
| Japanese | 1, 3, 5, 7 |
| Comedy | 2, 3, 7, 8 |

Only 3 and 7 appear twice. Finding the shared IDs is called an intersection.

In PostgreSQL you describe the result. Its **query planner** estimates the cost of different ways to get it.

Jo’s shortlist

```
SELECT * FROM trailers
WHERE language = 'Japanese'
  AND genre = 'Comedy'
```

Here the planner combines two indexes before fetching full records. With different data it might use one index or scan the table. SQL lets you ask either way.

For a DynamoDB **Query**, the app picks one table or index and supplies a **partition key**. Think of that key as the label on a group of entries. Here the app opens the language index at “Japanese”.

That’s a good fit for the original language page. For Jo’s shortlist, the app adds a genre filter. DynamoDB reads the group first, then discards the dramas. A filter can shrink the reply without reducing the work.

The festival needs this report today. There’s no time to build another index. On this board reading an index entry costs 0.25 ms and reading a trailer record costs 2 ms.

| Check | Target |
| --- | --- |
| Complete within 200 ms | 95% |
| Indexes | At most 2 |

Measure DynamoDB. In Work per search, compare records fetched with matching trailers.

## Goal 2 · Jo’s picks go public

The festival loved Jo’s list. Now its home page shows Japanese-language comedies to every visitor. A search that was quick enough for one editor has a queue of readers waiting behind it.

Each visit repeats the work of finding IDs in both lists. The team can afford one more index. Could it do some of that work when a trailer arrives instead?

A **composite index** organizes entries by several fields together. PostgreSQL can keep one ordered list by language, then genre. In DynamoDB, language can label a group and genre can be its **sort key**, which orders entries within that group.

A few entries in the new index

| Language | Genre | IDs |
| --- | --- | --- |
| Japanese | Comedy | 3, 7 |
| Japanese | Drama | 1, 5 |

Both designs can go straight to Japanese comedies. The app now supplies genre as part of the DynamoDB key condition, so the database can skip the dramas.

Yes. We know exactly what the home page asks for. Both Composite options can answer it with the same work in this experiment. Each new trailer also takes space and an update in the third index.

Imagine Jo asks for Japanese trailers by release year tomorrow. The new index still groups them by genre. Which part of her new request would need extra work?

Use Search plan on Node.js to test a prepared catalog. In production, building a new index takes time and storage.

| Check | Target |
| --- | --- |
| Complete within 200 ms | 95% |
| Indexes | At most 3 |

Measure the separate indexes under the rush. Then try either Composite plan.

## What you learned

One fast search tells you that the index fits the question. All three databases can index several fields together.

Before choosing a database, ask who shares the data, how often the questions change and which answers must be current as soon as you save.

## Review notes

Compare filtering after a query, intersecting IDs and maintaining a third index. Retain puzzle.
