# Campaign workshops and scenarios

For the current **Play campaign** path, see [One architecture per scenario](campaign-architecture.md). Its 20 scenarios share a physical installation within each story.

## Earlier desk workshops

**Play Tutorial** starts Your first web server. **Scenarios** includes New Grad, Junior, Senior and Staff. The [curriculum](curriculum.md) maps first introductions and later applications. See the [New Grad playthrough](campaign-playtest-report.md#new-grad-progression-review).

Most scenarios carry the board forward. Order fulfillment, On call and Lost acknowledgement supply separate boards for their goals. Continue resumes unfinished work. Restart opens the first goal with fresh progress and preserves earlier scores.

Each wired scenario has one Build menu and one set of inspector fields across all goals. The scenario can use the difficulty’s full toolkit or a smaller set. Switching goals preserves the available equipment, settings, choices and connection rules even when the next goal supplies a fresh board. The queue uses the same scheduler for video, parcels and ordered writes. Its connected consumers determine which jobs it can dispatch. [New Grad inspector profiles](new-grad-control-profiles.md)

Lab-format chapters open with the customer’s situation and concrete requirements, a worked comparison, and an open challenge. The lesson introduces relevant technology on first use. The installation carries into the next requirement. Optional workloads become available after the first graded measurement. Completion returns to the chapter’s rank tab. [Junior curriculum and design decisions](junior-workshop-design.md)

The [red New Grad playthrough and design record](campaign-playtest-report.md#red-new-grad-playthrough-and-design-record) follows the twelve chapters in play order. The [scenario flow follow-up](campaign-playtest-report.md#scenario-flow-follow-up) records the implemented navigation changes and why they were made. The [earlier campaign playtests](campaign-playtest-report.md#priorities) record prior findings, replay comparisons, and implemented fixes.

| Rank | Systems players work with |
| --- | --- |
| New Grad | Database capacity and connection pools, embedded storage and SQLite, SQL joins and document layouts, static assets at the edge, queue fairness and ordering, public ingress and resource ownership, Redis, eviction, video scheduling, API gateways and reservations |
| Junior | App-outage qualification and lease, link, buffer and CPU sizing under a budget, shared workers, upload intake, acknowledgements and dead letters, idempotent writes, index feeds, atomic bids and closing times, locality and bottleneck diagnosis (hidden: fleet scaling, chat history) |
| Senior | Replication and failover, commit acknowledgement, load-balancer health checks, protected caches, payment retries, Kafka partitioning, offsets, lag, retention and replay, Cassandra partitioning and consistency, and feed fan-out |
| Staff | Kubernetes placement and recovery, DNS and independent transit, telemetry, backup and promotion, object storage, shard routing, durable producers, mirrored settlement and indexed short links |

### Finding a specific system

Choose a difficulty tab in **Scenarios**. The standalone boards are temporarily hidden while the workshops are the focus. Workshops teach backend concepts through measured examples and changes on the board. Service mesh and service discovery are future topics. They need simulation behavior and a measurable player decision before they become campaign scenarios.

[The publishing platform and The byline correction](sql-vs-nosql.md) follow the same publication through a 34-post import, a featured-author read surge, and an urgent byline correction. The results report index-maintenance work, read deadlines, and freshness after acknowledgement. Both indexed PostgreSQL and referenced MongoDB can satisfy the rename. The work saved by embedding a name during the surge becomes work owed on a correction.

**Size the request path** delivers the same sixteen requests at different times, then qualifies a design under a 17-credit lease. **Shared render farm** keeps the same finals and previews and moves the artists’ review rush: after the finals (lend toward the short jobs), then during them (reserve capacity, because a busy node cannot lend).

## Authoring

Follow [Every puzzle uses the same rules](../../AGENTS.md#every-puzzle-uses-the-same-rules) for new content, revisions, balance work and mechanic fixes. Start at the [playable Campaign](../../app/src/lib/pallet/works/course.ts). A [scenario](campaign-architecture.md) gives the player one installation. Each goal changes the question asked of it.

1. Name the decision the player faces. List the existing operations, the input that changes and the measured promise. Try changing the workload or constraint before adding a mechanic.
2. Declare the equipment, records, arrivals, incidents and targets in the profile. Use [bindBoard](../../app/src/lib/pallet/works/catalog.ts) to pass the operational profile, installed pins and seed to the application. Keep identity and story in the authoring layer.
3. Compose [shared operations](simulation-engine.md#three-responsibilities-for-every-scenario). Add a missing rule once to the shared implementation and demonstrate a second use with unrelated data. Never introduce a goal-specific execution path, scoring exception or simulated result in the UI.
4. Run `npm test` from `app/` for the shared frameworks. Play through the installation, carry the previous build forward and compare a plausible failure and a win on the same demand. Trace the customer consequence to the actual work. Keep example designs in playtest notes. Accept any build that meets the promises.

For example, the first goal can ask a workshop to save a fin schematic. The next shift needs the latest revision immediately after a save. Schedule a read of the same key against the existing storage and replication rules. Grade the revision actually returned and the time it took. If the original build already works, it earns the win.

### Earlier desk integration

The earlier desk uses `app/src/lib/campaign/catalog.ts` for recipes and `installed-profiles.ts` for bindings. The same shared-engine rule applies. Interactive measurement and headless scoring use the same clock and operations. For example, the newsletter rush uses a demand profile for reads and publishes and resolves the connected store, layout and index from the installed board.

Grade the customer promises directly. For a scheduling exercise, show each workload’s deadline result. For a capacity exercise, show service and spend together. List secondary effects in `observations` to compare them alongside the current and previous measurements. Increase `gradingVersion` when an older pass would certify a design that falls short of a revised promise. Use `measurementVersion` when the original pass is still valid and the new readout needs metrics absent from older attempts.

A recipe can also reference a typed incident brief containing its own component graph. The graph supports named inputs and outputs, previous-tick feedback, seeded demand, incident timing and customer promises. **Photo wire** combines the public ingress and private storage graphs. A new device belongs in the simulation layer. Its metrics and commands can then be used in multiple recipes.

## Reviewing tutorials and workshops

Assume a CS student or backend engineer who is new to the game. Explain the game's controls at the point of use. Spend the lesson on a decision that distinguishes two plausible designs. Follow the first publish through its acknowledgement and readback, then compare the work a query or data layout adds. A missing cable belongs in the wiring cue or failure diagnosis.

- **Check the engineering claim.** Write down the concept, the decision, and the outcome a player should be able to explain. Name the relevant engine and property, such as SQLite's single writer, PgBouncer's connection reuse, or the cost of propagating copied author names in MongoDB. Define each option the lesson expects the player to compare and show how it affects a measured outcome. Identify any model assumption that would change the explanation in production. Verify new product claims against primary documentation.
- **Compare plausible designs under matched demand.** Keep traffic and seed fixed when changing a policy. Check the customer's result and the cost it hides, such as queue time, stale reads, duplicate writes or lease. Play a second defensible design and a failed attempt. If more than one design passes, the brief and result should explain why. Worked examples are available immediately. The exercise is making and measuring the decision on the board.
- **Walk the flow in a fresh save.** Enter from the rank desk. Read every brief, lesson, prompt and scorecard in sequence. Open each relevant menu and follow the actual controls. Capture the first unclear action before consulting the source, then capture each handoff and recovery state. Check narrow and keyboard play, especially when the inspector closes or a measurement is interrupted.
- **Establish the premise before the requirements.** The opening tells the player who needs the system, what project or event created the problem, and what outcome matters. Then show the measurable requirements and start the lesson or goal. In a follow-up goal, explain what changed and why the existing design needs another decision. Check that the premise also makes sense on a direct link or resumed attempt.
- **Give each goal one teaching path.** Use a worked example followed by the actual board decision. Put optional practice replays after the player has seen the graded workload and knows what the replay changes. Flag pop quizzes and tutorial-mode selection prompts.
- **Introduce unfamiliar tools at first use.** Offer a skippable detail screen when a lesson introduces a named tool whose behavior matters. Explain its role in the request path, the property the player will rely on, the tradeoff and how the game models it. Close or skip the detail screen to resume the same lesson step.
- **Follow the cue and the chapter.** The brief has one primary action. Every next-step cue floats beside the actual control in the board or active dialog. Shared actions such as Measure always use their normal toolbar location. When a modal covers the toolbar, guide to its close control first and verify where focus moves on dismissal. The scorecard explains the failed promise or shows the next goal, and the final scorecard returns to the rank desk. Check that every goal can access the scenario’s complete menu. Guide the controls relevant to the current goal. Related goals can share a board, and a capstone should combine earlier decisions when there is a meaningful combined tradeoff.

Record scope and exclusions, the first unclear or trivial step, the matched measurements, and the reason for each design decision in the [campaign playtest report](campaign-playtest-report.md).

## Redundancy boards

Junior’s **App outages** chapter opens with **Lose an app server**. A read travels from the fiber through a load balancer and an app to storage, then returns along the installed cables. The first experiment compares one larger app with two separately connected apps. The final goal tests every eligible app outage under 120 reads per second and a $60/hour lease. The evidence names the first missed reader and shows the worst fault case first.

In Junior, **Measure** plays a representative 12-second outage on the board and scores each serving app as the fault target under the same demand. Run details show each target, timely outage reads, and an example reply path. The separate outage lab provides **Trip target** and **Qualify design** controls for targeted replay. At least 90% of reads must return the expected version within 200 ms both during the outage and across the run. Writer drills also allow at most two consecutive seconds without an acknowledged write and zero lost acknowledged edits. Results list the worst case first.

New Grad includes independent ingress paths and replicated reads. DNS cohorts hold their addresses for two seconds. Senior adds probe cadence, removal and recovery thresholds, write acknowledgement and promotion. A confirmed power loss fences the former writer. A live peer behind a broken replication cable cannot acknowledge a synchronous edit. Staff adds a second site and a qualification spanning all four failure classes.

On Everything Floor, **Compare designs** can trip the same machine, cable or site on the live and checkpoint boards. Both report arrivals and replies observed during the interval.
