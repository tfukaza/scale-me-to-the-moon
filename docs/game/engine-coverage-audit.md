# Release simulation coverage

The audit found **no second grading clock on a connected release workload**. One shared simulation engine supports several application models, two main playback systems and a dedicated large-fleet worker. Some desk setups fail before any simulation starts. Some visual effects illustrate state without representing an individual observed transaction.

Paths below are relative to `app/src/lib` unless specified. Counts describe registrations in this checkout. Routes can share a workload, so adding the rows would overstate the number of distinct puzzles.

## How coverage was checked

A temporary Vite SSR probe instrumented construction and `advanceTo` on `game/engine/engine.ts` in memory. It recorded the originating model, seed, advance count and last simulated time. It ran starter pins through each shift's public `measure` callback and finished each visible desk workload through its own model. Seed 7143 reached every advancing engine. A positive clock confirms execution, not a win or proof that every control matters.

| Surface in app/src/routes | Work exercised | Observed advancing engines |
| --- | --- | --- |
| /campaign | `pallet/works/course.ts` and `scenario.ts`, 20 scenarios | 95 of 95 goals |
| Practice and optional shifts | `workshop-boards.ts` and `catalog.ts` extras | 116 of 116 and 24 of 24 |
| /tutorial and /workshops/eclipse-relay | `tutorial.ts` lessons and `eclipse-relay.ts` | 20 of 20 and 1 of 1 |
| /workshops/[tier]/[chapter] | `campaign/chapters.ts` visible menu, 56 chapters with 119 workloads | 81 of 92 construction starts, all 92 with necessary links, 16 of 16 infrastructure and 11 of 11 calendar |
| /tutorial/news | `factory/tutorial-profile.ts` with a connected client, app and primary | 1 measured run to 8,000 ms |
| /preview/pallet-works | `catalog.ts` playable list and its extras, including repeated material | 95 of 95 and 4 of 4 |

The linked desk remains accessible even with `release.ts` standalone levels off. Its two redundancy drills, `lose-an-app` and `survivor-capacity`, are included in the 92. Nine variant choices across four desk profiles were also exercised. Old scenario URLs redirect where mapped or hit the release guard. Disabled sandbox, independent levels, archive code and static artwork contribute no extra release levels.

## Trace from a player decision to a result

`catalog.bindBoard` removes story, progress and starter fields before handing the application its operational profile. `fitting.ts` resolves socket pins. `PalletWorks.svelte` and `playback.ts` consume receipts, timed marks and application traces. Replaying, changing speed or scrubbing reads those observations. The following counts partition the 95 Campaign goals.

| Goals | Controls and work | Measured evidence |
| --- | --- | --- |
| 17 | Kit service, museum, uplink and two sites use `kit-path.ts` and `path.ts` to run routes, keys, storage and cache policies through PacketLine | Request slips, grid operations, disk and delivery marks |
| 11 | Blueprint depot and launch crews configure queries and packing through `table-program.ts` and `recipe-program.ts` | QueryLine and recipe-line record checked rows, packages, record work and actual replies |
| 8 | Replays and review room configure queues and worker capacity in `line.ts` | `game/resources/line-jobs.ts` attempts, tickets and completed output |
| 4 | Fifth disk changes ownership, copying and cutover in `fleet-growth.ts` | StorageRun and migration record reads, edits and transfers |
| 24 | Cluster placements in `fleet-cluster.ts` and `advanced-fleet-run.ts` cover assembly, launch control, recovery, screenings and relay | InfrastructureRun admissions, host state, broker attempts, disk visits and regional routes |
| 6 | Launch archive connects `senior-video-line.ts`, `campaign/video-plan.ts` and `factory/engine.ts` | Dispatch tickets distinguish receipts, queuing and completed storage |
| 8 | Control room and flight computer use `campaign/run-platform.ts` and `campaign/ai-workload.ts` | Actual work spans, token accounting and slot occupancy |
| 4 | Fleet contract supplies lease policy to `game/resources/portfolio.ts` | Hourly accounting, demand served and cost, without individual packet journeys |
| 13 | Moonshot and Sky prints use `scale-run.ts` and `game/infrastructure/service-line.ts` | InfrastructureRun aggregates, host activity and sampled traffic |

`game/engine/finite-run.ts` is a bounded callback adapter for the first three rows. Infrastructure, calendar and factory models own their state transitions but use the same Engine scheduler and seed. Different finish boundaries and aggregation windows remain meaningful. A sampled cable pulse alone cannot establish throughput.

**Sky prints** has a separate view. `/shipyard` redirects into Campaign. `shipyard/Shipyard.svelte` sends the connected hosts, the read order and local cache lifetime for each service to `shipyard/measure.worker.ts`. Its `runLine` and final checks matched `pallet/works/shipyard-course.ts` on all seven starters. Goal 7 sent 179,438 requests, served 57,320 and recorded 85,289 sampled legs, one successful publication and one replication. The regular shift journal is empty by design. `lineAt`, `lineTotals` and `line-trip.ts` project measured host, request, owner and standby evidence. The initial probe compared worker computations directly. The browser pass then followed open #852 and print #864 across edits through the worker. The sampled lookup records the actual caller, table or RAM, and the fill and expiry times of a hit. It becomes visible at lookup, independently of delivery. A direct API hit returns to the crew after local work. A print still goes to a renderer. Both use the same Pod-local cache rule.

**Pod lifetime.** `lineAt` reads the current occupant’s fills, expiry and outstanding calls from the shared resource history. An outage, deletion or restart closes that lifetime, including a restart that retains the Pod number. Two synthetic keys verified that a hit on the older key leaves the newer fill and its expiry alone. In a 179,438-call stress run, 353 of 632 fills came from calls outside the journey sample. They still moved the reader. `findRead` limits navigation to sampled journeys in the current lifetime and `nextReady` follows recorded placement. In [Dark archive](scripts/sky-prints.md#watch-a-replacement-warm-up), changing the budget from 15 to 13 reversed the verdict at 13.77 credits. The frames, transfers, storage history and the two selected prints matched the original after that edit and after renaming and reordering the contract.

The fixed seed produced the same frames, history, flights, writes and sampled requests after changing the title, goal position and description. Changing just the target from 99% to 96% passed a run that still had 32 stale opens. All 256 template combinations survived serialization. The 68 preceding encodings loaded with and without a standby.

**Desk** uses `WorkshopGame.svelte`, `campaign/workshop-run.ts`, installed profiles and `campaign/simulation-profile.ts`. `game/model-run.ts` drives the selected model and `campaign/runtime.ts` scores its output. Live edits enter through `campaign/live-attempt.ts`. InfrastructureGame and CalendarGame use InfrastructureRun and portfolio directly. GameShell and pace control playback. The older claim that every page uses GameShell is stale.

### Pending reads

The optional read clip flows from the program through `ReadRoute.coalesce` to `InfrastructureRun`. One Pod and key own the table visit. A waiting request keeps its deadline, wanted revision and reply route. The shared history distinguishes waits from CPU queues, database calls and hits. A four-request synthetic workload exercised one read, one expired waiter, a wrong version and two timely deliveries. Also checked independent keys, two Pods, an empty result, loss of the calling host and recovery. A leader can fail on the last hop after a follower receives the answer.

All 1,024 combinations of read order, fallback, lifetime and clip round-tripped through the saved layout. In [One hot drawing](scripts/sky-prints.md#share-a-read-while-it-is-in-flight), compact and extended routes gave identical frame, transfer and Pod histories on seeds 7143 and 4205. Each of the 3,496 flights took 4 ms. Renaming and reordering the goal preserved those observations. A cap of 3 credits failed the 4.20-credit run without changing the work. The historical field `stale` counts version mismatches in both directions. The ticket shows what the crew actually received.

## Exceptions and interpretation

- Seeded link loss is opt-in on the refund Campaign, factory request paths, city network, infrastructure flights, and the finite packet, query, recipe, job and storage runs. Incident circuits, upload intake, agent workflows, refund approvals, shard migration and feed deliveries also use it on their modeled crossings. Some older desk models still use scripted acknowledgements or precomputed trips. They need delivery events to distinguish a dropped request from a committed operation with a lost reply.

- Eleven bare starts returned a failed preflight with empty metrics via `missingPath`. These were buffer-admission, upload-status, async-receipt, dead-letters, auction-night-queue, auction-night-closing, big-publisher, hot-link, market-storage, delivery-backlog and mixed-audience. `starterInstallation` reached 90 of 92. Installing and connecting PostgreSQL for the two upload cases reached the remaining engines and produced real failure metrics.
- No Campaign starter advanced multiple worlds. Practice app-outages 1 and 2 and the matching first lesson run three independent host failures in `path.ts`, concatenate replay windows and grade the worst. On the desk, cache-eviction compares two policies, the-night-shift-policy rechecks a final policy, ingress-rate-limit runs prerequisite checks and a rush, and survivor-capacity measures different faults. These are independent experiments. The displayed example can differ from the one responsible for the grade.
- Preview studies have their own scope. Backend construction, pallet yard and shared H1 use Engine or InfrastructureRun. Blueprint library uses PacketLine, module-grid, progress and feed resources. Its endpoint projection and disassembly exercises in `linked-values.ts` and `assembly-save.ts` are pure shared operations counting work with no simulated latency. They supply no Campaign timing or grades.
- A second pass replaced pad names, socket titles, hints and option labels at the application boundary. All 257 pairs across Campaign, practice, extras, tutorial, Eclipse and shared H1 retained the same check values, durations, mark times, operations, keys and endpoints. This isolates display labels. It does not cover the desk, every pin combination, goal regrading, all internal state or frame accuracy.

## Ranked follow-up

1. **Separate illustrations from measured journeys.** `factory/access-session.ts` spaces replay requests by ordinal and adds illustrative leg delays. `factory/infrastructure-art.ts` animates periodic traffic on ready links. Use measured transfer intervals for a trace a player can follow, or present these as activity indicators. Neither visual should be used to diagnose exact timing.
2. **Remove remaining desk coupling.** `campaign/installed-systems.ts` maps display strings such as “Least recently used” to behavior. `campaign/growth-design.ts` uses workload IDs in demand construction. Put policies and demand windows into typed profile data and repeat the relabel probe there.
3. **Make preflight and comparison scope explicit.** Return a typed missing-path result instead of a no-op model. Label the graded run and the replayed run when a desk shows one fault out of several. Preserve distinct results when comparing policies.
4. **Maintain a reachability check.** Enumerate visible routes, execute each callback, allow declared preflights and record which models advance. Keep runtime invariants in the existing `game/__tests__/simulation-engine.test.ts`. The older engine-rules suite named in development guidance is absent.
