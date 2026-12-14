# Tiny Orbit Scaling · Part 1 — Sharding

*New Grad*

Dozens of studios are printing festival tickets at once. Spread new links across PostgreSQL servers so the printers can keep up.

The studio dashboard now uses PostgreSQL. Can the printers keep up if every new link goes to the same disk?

## Goal 1 · The festival rush

The festival program is ready. Now dozens of studios need tickets with QR codes that open their trailers. Jo’s team still approves each short link in the studio dashboard before printing.

Back on the link service, PostgreSQL updates the code and studio index together. The print shops send three batches of requests. Confirmations are slowing down even though each lookup is quick.

An index helps Jo find a trailer quickly. Each new link still needs two writes. Our single server has to finish every one of them.

A read replica could answer more visitors, but the primary would still handle every publish. What if several servers could each own different links?

At least 95% of each request type must finish correctly within **200 ms**. Storage can cost up to **$48/hr**.

| Print batch | Starts |
| --- | --- |
| First | 1 s |
| Second | 6 s |
| Third | 11 s |

Measure one server. Can its queue clear between batches?

A **shard** owns part of the data. With four shards, four servers can work on different codes at once. The app needs a rule that always sends a code back to its owner.

Each PostgreSQL building is an independent server at $12/hr. We’ll add three and wire them to Node.js. This practice board redistributes links before each run.

A **hash** turns the key into a repeatable number. Divide it by four and use the remainder, a number from 0 through 3, as the shard number.

Use the same rule to save and read

```
hash("k7x") = 1842754381
1842754381 % 4 = 1
```

The % operator gives the remainder. Changing the number of shards can change the answer, so a real team must move records carefully.

When Jo scans tiny.example/k7x, Node.js calculates the same number and asks only shard 1. Follow another code to see how the other servers share the work.

The creator index has its own routing rule by studio. Saving a link may now involve two servers. We’ve supplied the routing and coordination for this experiment.

In production the team would also need to move existing data safely and check that both lookups still work.

## What you learned

A replica copies records. A shard owns a share of them. Dividing ownership let multiple servers accept writes at once.

More servers cost money. Queries without a routing key can visit several servers, and moving to a different shard count can move existing records. What if everyone asks for the same code?

## Review notes

Keep PostgreSQL and its indexes. Build and wire three more servers. Compare per-server queues, rows and cost. Retain puzzle.
