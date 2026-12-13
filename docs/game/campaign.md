# Campaign workshops and scenarios

**Play Tutorial** teaches the floor controls by building a publication and measuring reader latency and read-your-writes. **Scenarios** lists the lesson chapters for New Grad and Junior. The [curriculum](curriculum.md) records the rank guideline, the current order, the hidden chapters and the quality bar. Each card opens the active goal’s brief. The brief gives the objective, the score targets, and a lesson or board action. Guided chapters (Catalog launch, Guestbook, Festival poster) replace the brief and lesson with story pages and a granular objective list. **Festival poster** has the player add Cloudflare in front of a Node.js origin, purge on publish for links printed on tickets, then switch to versioned URLs when the festival app controls the link. **Start goal** takes the player to the board. A callout highlights the relevant control, and **Measure** checks the customer promises.

Each chapter saves one editable installation across its goals. **Measure** checks the active goal. The result sends players back to the board after missed goals, offers the next unfinished goal after a pass, or returns to Scenarios once the chapter is complete. Reentering an incomplete chapter resumes its unfinished goal. A completed chapter can be replayed from its first goal. The title screen’s **Continue** uses the same progress.

Workloads in the New Grad format offer the rank’s full Build menu. Lab-format workloads (`lab-profiles.ts`) offer the tools relevant to the active goal. Both ranks use inspector profiles drawn from the shared policy registry. The installation carries its settings through the chapter. The queue uses the same scheduler for video, parcels and ordered writes. Its connected consumers determine which jobs it can dispatch. [New Grad inspector profiles](new-grad-control-profiles.md)

Lab-format chapters open with the customer’s situation and concrete requirements, a worked comparison, and an open challenge. The lesson introduces relevant technology on first use. The installation carries into the next requirement. Optional workloads become available after the first graded measurement. Completion returns to the chapter’s rank tab. [Junior curriculum and design decisions](junior-workshop-design.md)

The [red New Grad playthrough and design record](campaign-playtest-report.md#red-new-grad-playthrough-and-design-record) follows the twelve chapters in play order. The [scenario flow follow-up](campaign-playtest-report.md#scenario-flow-follow-up) records the implemented navigation changes and why they were made. The [earlier campaign playtests](campaign-playtest-report.md#priorities) record prior findings, replay comparisons, and implemented fixes.

| Rank | Systems players work with |
| --- | --- |
| New Grad | Database capacity and connection pools, embedded storage and SQLite, static assets at the edge, queue fairness and ordering, public ingress and resource ownership (hidden: Redis, eviction, video scheduling, API gateways, reservations) |
| Junior | App-outage qualification and lease, link, buffer and CPU sizing under a budget, shared workers, upload intake, acknowledgements and dead letters, idempotent writes, index feeds, atomic bids and closing times (hidden: fleet scaling, chat history) |
| Senior | Blog schema design, replication and failover, commit acknowledgement, load-balancer health checks, protected caches, payment retries, Kafka partitioning, offsets, lag, retention and replay, Cassandra partitioning and consistency, and feed fan-out |
| Staff | Kubernetes placement and recovery, DNS and independent transit, telemetry, backup and promotion, object storage, shard routing, durable producers, mirrored settlement and indexed short links |

### Finding a specific system

Choose a difficulty tab in **Scenarios**. The standalone boards are temporarily hidden while the workshops are the focus. Workshops teach backend concepts through measured examples and changes on the board. Service mesh and service discovery are future topics. They need simulation behavior and a measurable player decision before they become campaign scenarios.

**Blog data** follows the same publication through a 34-post import, a featured-author read surge, and an urgent byline correction. The results report index-maintenance work, read deadlines, and freshness after acknowledgement. Both indexed PostgreSQL and referenced MongoDB can satisfy the rename. The work saved by embedding a name during the surge becomes work owed on a correction.

**Size the request path** delivers the same sixteen requests at different times, then qualifies a design under a 17-credit lease. **Shared render farm** keeps the same finals and previews and moves the artists’ review rush: after the finals (lend toward the short jobs), then during them (reserve capacity, because a busy node cannot lend).

### Authoring

Add an experiment in `app/src/lib/campaign/catalog.ts`. The recipe supplies the stable goal ID, tier, controls, default settings, duration, timed actions, and measurable targets. The ID is also the progress key. Put the goal in its chapter and give it a starter installation and inspector controls. The inspector profile decides which settings the player can edit. The simulation profile in `app/src/lib/campaign/installed-profiles.ts` binds those settings and the connected equipment to the model that runs the workload.

For a worked example, follow **Publish the featured author**. Its definition in `workload-variants.ts` selects **Read surge** for grading. Its board binding reads the connected publishing store, layout, and index choice. The demand profiles in `blog-workloads.ts` control when reads and publishes arrive. The lesson measures installed examples against that same contract.

When a goal needs a new mechanic, implement a model (`PlayableModel` in `app/src/lib/game/model-run.ts`) that owns its engine, state, commands, and measurements. For example, a new delayed write can wait in a `BrokerQueue` for a `WorkerSlots` slot and schedule its completion on the `Engine`, as the blog trial's database does. The storage component applies the write and records its acknowledgement. Register that model in a profile with typed inputs and clock settings, then use its metrics for targets. Explain the decision with a matched lesson and anchor its next action to a visible control, machine, or connection.

Grade the customer promises directly. For a scheduling exercise, show each workload’s deadline result. For a capacity exercise, show service and spend together. List secondary effects in `observations` to compare them alongside the current and previous measurements. Increase `gradingVersion` when an older pass would certify a design that falls short of a revised promise. Use `measurementVersion` when the original pass is still valid and the new readout needs metrics absent from older attempts.

A recipe can also reference a typed incident brief containing its own component graph. The graph supports named inputs and outputs, previous-tick feedback, seeded demand, incident timing and customer promises. **Photo wire** combines the public ingress and private storage graphs. A new device belongs in the simulation layer. Its metrics and commands can then be used in multiple recipes.

A finite experiment hands its model each timed action before anything else at that moment, then asks the model to play the next interval on its own engine. Interactive measurement and headless scoring advance the same run. Open worlds supply their saved clock to the engine and retain their existing state formats.

Run `npm test` in `app` after changing a recipe. Curriculum tests require a unique URL, a failing starter configuration and a passing design for each scenario. Supply a reference design in the test for large multi-control exercises.

### Reviewing tutorials and workshops

Assume a CS student or backend engineer who is new to the game. Explain the game's controls at the point of use. Spend the lesson on a decision that distinguishes two plausible designs. Follow the first publish through its acknowledgement and readback, then compare the work a query or data layout adds. A missing cable belongs in the wiring cue or failure diagnosis.

- **Check the engineering claim.** Write down the concept, the decision, and the outcome a player should be able to explain. Name the relevant engine and property, such as SQLite's single writer, PgBouncer's connection reuse, or the cost of propagating copied author names in MongoDB. Define each option the lesson expects the player to compare and show how it affects a measured outcome. Identify any model assumption that would change the explanation in production. Verify new product claims against primary documentation.
- **Compare plausible designs under matched demand.** Keep traffic and seed fixed when changing a policy. Check the customer's result and the cost it hides, such as queue time, stale reads, duplicate writes or lease. Play a second defensible design and a failed attempt. If more than one design passes, the brief and result should explain why. Worked examples are available immediately. The exercise is making and measuring the decision on the board.
- **Walk the flow in a fresh save.** Enter from the rank desk. Read every brief, lesson, prompt and scorecard in sequence. Open each relevant menu and follow the actual controls. Capture the first unclear action before consulting the source, then capture each handoff and recovery state. Check narrow and keyboard play, especially when the inspector closes or a measurement is interrupted.
- **Establish the premise before the requirements.** The opening tells the player who needs the system, what project or event created the problem, and what outcome matters. Then show the measurable requirements and start the lesson or goal. In a follow-up goal, explain what changed and why the existing design needs another decision. Check that the premise also makes sense on a direct link or resumed attempt.
- **Give each goal one teaching path.** Use a worked example followed by the actual board decision. Put optional practice replays after the player has seen the graded workload and knows what the replay changes. Flag pop quizzes and tutorial-mode selection prompts.
- **Introduce unfamiliar tools at first use.** Offer a skippable detail screen when a lesson introduces a named tool whose behavior matters. Explain its role in the request path, the property the player will rely on, the tradeoff and how the game models it. Close or skip the detail screen to resume the same lesson step.
- **Follow the cue and the chapter.** The brief has one primary action. Every next-step cue floats beside the actual control in the board or active dialog. Shared actions such as Measure always use their normal toolbar location. When a modal covers the toolbar, guide to its close control first and verify where focus moves on dismissal. The scorecard explains the failed promise or shows the next goal, and the final scorecard returns to the rank desk. Check that each control exposed by the scenario profile serves the current goal. Related goals can share a board, and a capstone should combine earlier decisions when there is a meaningful combined tradeoff.

Record scope and exclusions, the first unclear or trivial step, the matched measurements, and the reason for each design decision in the [campaign playtest report](campaign-playtest-report.md).

### Redundancy boards

Junior’s **App outages** chapter opens with **Lose an app server**. A read travels from the fiber through a load balancer and an app to storage, then returns along the installed cables. The first experiment compares one larger app with two separately connected apps. The final goal tests every eligible app outage under 120 reads per second and a $60/hour lease. The evidence names the first missed reader and shows the worst fault case first.

In Junior, **Measure** plays a representative 12-second outage on the board and scores each serving app as the fault target under the same demand. Run details show each target, timely outage reads, and an example reply path. The separate outage lab provides **Trip target** and **Qualify design** controls for targeted replay. At least 90% of reads must return the expected version within 200 ms both during the outage and across the run. Writer drills also allow at most two consecutive seconds without an acknowledged write and zero lost acknowledged edits. Results list the worst case first.

New Grad includes independent ingress paths and replicated reads. DNS cohorts hold their addresses for two seconds. Senior adds probe cadence, removal and recovery thresholds, write acknowledgement and promotion. A confirmed power loss fences the former writer. A live peer behind a broken replication cable cannot acknowledge a synchronous edit. Staff adds a second site and a qualification spanning all four failure classes.

On Everything Floor, **Compare designs** can trip the same machine, cable or site on the live and checkpoint boards. Both report arrivals and replies observed during the interval.
