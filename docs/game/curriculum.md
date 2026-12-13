# Curriculum

The Scenarios menu lists the lesson chapters for **New Grad**, **Junior** and **Senior**. Staff is hidden until it has chapters that meet the quality bar. The chapter list, its order and its rank live in [`chapters.ts`](../../app/src/lib/campaign/chapters.ts).

## What each rank teaches

| Rank | Focus |
| --- | --- |
| New Grad | Fundamentals. A regular database first, then alternatives to it, caches and edges, queues and access control. |
| Junior | Design concepts that matter at scale, not specific stacks: scaling out vs up, sizing a path, sharing compute, async intake, recovery and idempotency, and correctness under concurrency. Levels should make these choices visibly matter. |
| Senior | End-to-end designs, one full interview prompt per chapter ([capstones](senior-capstones.md)). Schema design, replication and commit acknowledgement appear as acts inside them. |

## Quality bar

All levels should match the **Catalog launch** and **Guestbook** guided levels (`primary-capacity`, `connection-pool` and `embedded-store` in [`guided-scripts.ts`](../../app/src/lib/campaign/guided-scripts.ts)). **Festival poster** ([`festival-scripts.ts`](../../app/src/lib/campaign/festival-scripts.ts)), **Dispatch desk** ([`dispatch-scripts.ts`](../../app/src/lib/campaign/dispatch-scripts.ts), **Public market** ([`market-scripts.ts`](../../app/src/lib/campaign/market-scripts.ts)) **App outages** ([`outage-scripts.ts`](../../app/src/lib/campaign/outage-scripts.ts)), **Size the request path** ([`packet-scripts.ts`](../../app/src/lib/campaign/packet-scripts.ts)) and **On call** ([`oncall-scripts.ts`](../../app/src/lib/campaign/oncall-scripts.ts)) were rewritten to this bar. On call asks the player to diagnose before fixing: PostgreSQL's inspector shows Database work (busy connections against its full-speed mark, query speed, cores busy, queries answered against asked), and the script teaches the halving test. Each of its goals keeps its own board (`separateBoards` in `chapters.ts`). When a chapter uses technology the player hasn't met, explain what each piece is and does before asking them to change it (Dispatch desk's "Why a queue?" page covers RabbitMQ and Celery):

1. **Story first.** Say who the player is, who the customer is and what was built "initially". Don't open with the technology.
2. **Look around.** The first objective is to pan and zoom the board and follow a request through it.
3. **Measure before changing.** Rehearse realistic traffic and find where it hurts before buying anything.
4. **A twist motivates the technology.** A story page names the problem in plain terms. A second page lists the options with plain pros and cons, including the ones that don't fit this time and why.
5. **Granular, state-derived objectives.** These sit in the top-left panel, one board action each: add, wire, retire, tune, measure. Each is checked from the board state, not from button clicks. When a step depends on what a run tested, read `GuideContext.measured`, the board as it was at the latest graded measurement.
6. **Titles never give away the answer.** There is no comparison table of simulation internals. The lesson window no longer has a "What the simulation shows" section.

The pieces are `guidedScripts[workload]` (data), `ObjectivePanel.svelte`, `StoryWindow.svelte`, and the wiring in `WorkshopGame.svelte`.

## Current order

| Rank | Visible | Hidden (kept, not listed) |
| --- | --- | --- |
| New Grad | Catalog launch → Guestbook → Festival poster → Dispatch desk → Public market | Viral blog, Night shift, Premiere Night, Last seat |
| Junior | App outages → Size the request path → Shared render farm → Upload intake → Worker recovery → Lost receipt → Index updates → Auction Night → Midnight Drop → On call | Launch day, Chat catch-up |
| Senior | Make a video site (six acts) | Blog data, Stay online |

Hidden chapters predate the lesson format; their cards had bespoke art rather than the graduation cap. Catalog launch is the exception: it was rebuilt to the quality bar and opens New Grad because it introduces a regular database (PostgreSQL) before Guestbook offers SQLite as the simpler alternative.

## Rank vs workshop format

A chapter's `tier` is its rank: the Scenarios tab, the URL (`/workshops/<rank>/<chapter>`) and the equipment it can build (`toolkit(tier)`). Each workload's recipe `tier` must match its chapter's rank. `chapters.test.ts` checks this.

The **workshop format** follows the workload. Workloads with an entry in [`lab-profiles.ts`](../../app/src/lib/campaign/lab-profiles.ts) (`isLabWorkload`) use the lab format: a fixed tool list, curated controls, practice-gated variants, a trade-off summary and lesson seed 7143. All other workloads use the New Grad inspector profiles in `inspector-profiles.ts`.

To move a chapter, move its entry in `chapters.ts` and set the recipe `tier` of each workload in `catalog.ts` (or `depth-transfer-catalog.ts`, `redundancy/scenarios.ts`, or the `fleet-planning` registration in `installed-profiles.ts`). Saves aren't migrated; this is a greenfield project.

## Gaps against the bar

Catalog launch, Guestbook, Festival poster, Dispatch desk, Public market, App outages, Size the request path and On call have guided scripts. Every other visible chapter still opens with a brief and a `lab()` comparison lesson, so it needs the full treatment: a story, a look-around step, a twist with pros and cons, and granular objectives.

- **Lost receipt, Index updates** (New Grad format, now in Junior). Their topics (idempotency, offsets and duplicate events) fit Junior. Their boards still use the New Grad inspector style.
- **Junior chapters in general.** They teach the right ideas but lean on lab comparisons. They should become design problems where the player's architecture choice (more apps vs a bigger app, a separate database host, async intake) decides the outcome.

## Future work

- **Junior scalability levels.** Horizontal scaling behind a load balancer, separating the database from the app host, and stateless app servers that make scale-out safe. Launch day (load balancer, fleet planning, draining) is a candidate base. App outages should lead into it.
- **Senior capstones.** Long, multi-act chapters on one growing board: a video site, an AI support agent, a concert on-sale. See [senior-capstones.md](senior-capstones.md). Blog data and Stay online fold into them as acts.
- **New Grad re-adds.** Viral blog (cache, TTL, eviction) is the natural follow-up to Catalog once it is scripted. Night shift and Last seat can follow.
