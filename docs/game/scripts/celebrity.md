# Moonrise Feed · Part 2 — The celebrity problem

## Design challenge

Jo reads both a local column and Kit’s dispatches. Compare the work paid at publication with the work paid at each visit. Keep both stories current.

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


Junior Campaign · Decide which stories need background delivery and where a reader will find the rest.

## A guest column from orbit

You run the subscriber feed at Moonrise News. Jo follows Ada for local astronomy news. Tonight she also follows Kit, an astronaut sending dispatches from orbit. Rae wants both columns on Jo’s usual page, newest first.

Your breakfast design prepares a list for each subscriber. When Kit publishes, Node.js saves one story in PostgreSQL and sends 256 delivery jobs through RabbitMQ. Celery adds one story ID to each follower’s list. Ada has just 16 followers. What happens to her story when it arrives behind Kit’s?

Kit posts twice with Ada’s story in between. Only Jo checks after each post. Rae wants at least 95% of visits current within 200 ms, at most ten extra list writes and no unfinished deliveries.

Publishing and reading are separate decisions. If you stop sending a writer’s jobs, their stories still exist in PostgreSQL. The app must ask for them when Jo visits or they’ll be missing. It merges the sources you enable by story ID, newest first.

Try measuring the current feed, then pause all new deliveries without changing the read path. Compare expected and displayed IDs. Which work disappeared? Where will Jo find the missing stories?

With just two writers and one visitor, there’s time to fetch both columns on demand. Jo gets her news without hundreds of deliveries to sleeping subscribers.

## Landing day

Rae links to the feed as Kit lands. Eight readers now follow Kit and eight local writers each. Two local stories surround Kit’s landing report. Readers arrive together 600 ms after each story and refresh 900 ms later.

Fetching nine writers for eight people takes 72 lookups on one database lane. Each costs 10 ms. A prepared list costs one lookup per visitor, but each delivery costs 20 ms per follower. Which work can you afford to repeat?

A shared Redis copy is optional. For example, author:kit stores Kit’s latest story IDs. A miss still goes to PostgreSQL. A hit can save a lookup, but yesterday’s copy can hide today’s landing. Check the IDs after publication as well as the wait on refresh.

Rae can now afford 40 list writes. Finish every update within 500 ms and keep at least 95% of visits current within 200 ms.

You built a hybrid feed. Local updates fit the delivery budget. Fetching Kit’s stories when fans arrive keeps one publication from flooding the queue. Redis can reduce repeated work, but only if readers still see the latest story.

## Self-review

The first experiment exposes missing coverage without prescribing the read settings. Eight readers × two lookups × 10 ms leaves room for travel. Two local deliveries of 16 entries cost 32 writes. The preview and landing share controls. Keep the queue capacity fixed. Redis holds per-author copies, never a shared personalized feed. See [cache-aside](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside) and [feed design](https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-news-feed).

## Everything App · After the landing

Jo follows the local workshops and Kit's orbital dispatches. Sol follows the workshops without Kit. They both open the latest three schematic posts during a shift that also serves uploads, search and chat. One ready-to-read inbox list per subscriber keeps pickup cheap, but every extra subscriber creates another write. A busy publication can leave unrelated workshop posts waiting in the same queue.

Open the inbox and compare completed and waiting copies. Then inspect the same reader on the Node.js floor. Querying followed authors from PostgreSQL lets Kit's readers bypass the copy queue. Each selected author requires an index probe, so fetching every workshop on every visit can push the delay into the database.

Try the inbox and an author Call together. Pack can merge the actual results in publication order and remove duplicate IDs. The inbox’s copy cutoff and the author Call's read cutoff are independent. Follow a reader whose page contains both sources, then check someone who never followed Kit. A missing route can produce an incomplete page. A full page can still be stale.

The study simplifies feed ranking to newest first. The numbers are game parameters. The architecture is inspired by separate retrieval and aggregation in [Meta's Multifeed](https://engineering.fb.com/2015/03/10/production-engineering/serving-facebook-multifeed-efficiency-performance-gains-through-redesign/) and write amplification measured on a [materialized home timeline](https://blog.redplanetlabs.com/2023/08/15/how-we-reduced-the-cost-of-building-twitter-at-twitter-scale-by-100x/).
