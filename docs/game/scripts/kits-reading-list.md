# The reading list • Personal kits

Moonrise crews order a six-part kit. Each master belongs in sixteen boxes. A change to a master can trigger sixteen updates through RabbitMQ, even if only one crew orders. Alternatively Node.js can clone the current master when an order comes in. A saved box takes one lookup, each master takes another. Where should the work happen?

## One test flight

Three masters change one at a time. Only one crew orders after each change. Ship at least 95% of the orders complete within 200 ms, with ten box updates available. Open a saved box and its delivery. Removing a copy job saves work. What fills the hole on the return trip?

## Eight simultaneous flights

Now eight crews order together 600 ms after each change. Keep the same delivery promise. There is no write cap, but every box update must finish within 500 ms. Trace the last crew. How many lookups are in front of it? Try preparing more of the box, then compare a fully prepared kit with one last direct lookup.

Fan-out on write spends work for absent crews. Fan-out on read repeats lookups when many people ask at once. A saved answer is a materialized view. A missing update can make it stale.

## Extra shift · One fewer batch

Keep the same eight crews. The factory can now afford 32 box updates. Three parts change during the run. Each change reaches sixteen boxes when selected. On each attempt, inspect crew 8's empty order, its saved box and the six delivered parts. Try changing just which one of the six masters the reader adds at pickup. Why does an identical last delivery cost a different number of writes?

This shift reuses the same projection service, filters, records, schedule and receipt comparison. Only the profile's write budget changes. Initial boxes are already populated at the start of the run. The cost comparison counts updates during the three publication waves.

## Model notes

The original [ordered news feed](reading-list.md) keeps multiple stories per author, while the six wells keep one current revision per part. This port tests work placement and freshness. It drops newest-ten sorting and reduces the eight sources to six. The profile supplies three edits and uniform audiences. The application fits independent prepare, clone and look-up filters. FeedService, PackageStore and the existing kit line own timed delivery and exact order comparisons. See [an interview exercise on feed fan-out](https://www.systemdesign.academy/interview/design-meta-news-feed).

## Playtest • 14 December

In a fresh 390 × 844 touch browser, preparing all six wells for one crew cost 48 writes. Direct reads took 78 ms and cost zero updates. Under the eight-crew burst the same direct design delivered only 37.5% of orders in time. Preparing five parts alone gave the last crew a 98 ms response missing its solar array. Adding the array on read delivered a complete box in 178 ms and all crews passed. A controlled replay also accepted full prepacking. Fetching all six masters in addition to the saved box reduced timely completion to 25%.
