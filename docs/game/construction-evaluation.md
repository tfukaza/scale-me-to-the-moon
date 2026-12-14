# Construction lab results

[Design decision](backend-construction-study.md) · [Play locally](http://127.0.0.1:5197/preview/backend-construction) · [Coverage](construction-coverage.md)

Compare against the locally committed baseline `ca675fc`. To restart the study from the experiment worktree, run the following from its root.

```sh
cd app
npm ci
npm run dev -- --host 127.0.0.1 --port 5197 --strictPort
```

Choose Reading lists for all four demand patterns or Order credits for the crash and outage. Select a socket, then a module. Use Send to for a forward cable. Empty sockets pass through. A module already on that track swaps with the selected socket. Measure runs live, Instant goes to the end, and switching views keeps the same design. Switching chapters or reloading starts over. There is no campaign save integration.

## Matched demand

Seed 7143, deterministic arrivals. Six seconds per run. The source and any installed copies begin warm with one story per group. Publish at 200, 2,000 and 3,800 ms. Visit 600 ms after each wave and again 900 ms later on mixed demand. Include every offered visit in the final denominator. An incomplete response cannot count as timely. The query returns up to ten unique IDs newest first. The visitor must see the right IDs within 200 ms.

| Demand | Design | Timely and current | List writes | Lookups | Longest completed visit | Pending at end |
|---|---|---:|---:|---:|---:|---:|
| Quiet | Read at visit | 100% | 0 | 24 | 96 ms | 0 |
| Quiet | Prepare all | 100% | 48 | 3 | 26 ms | 0 |
| Local burst | Read at visit | 25% | 0 | 192 | 656 ms | 0 |
| Local burst | Prepare all | 100% | 48 | 24 | 96 ms | 0 |
| Wire service | Prepare all | 0% | 289 | 3 | 26 ms | 239 |
| Wire service | Read at visit | 100% | 0 | 6 | 36 ms | 0 |
| Mixed | Prepare all | 33.3% | 215 | 48 | 96 ms | 73 |
| Mixed | Read at visit | 25% | 0 | 432 | 736 ms | 0 |
| Mixed | Split at 32 | 100% | 32 | 96 | 176 ms | 0 |

**The fastest replies can be wrong.** In the wire-service case the 26 ms design misses six story IDs across three visits. Its peak queue is 348. The mixed split completes its slowest update in 324 ms. A filter gap loses stories. Overlapping paths can read the same ID twice and spend extra capacity. The merge only returns each ID once.

The paired tests compare the real feed model with the new graph under the same demand and policies. Write counts, pending counts and timely percentages agree for the compared policies. Query completion in the new runner is 2 ms earlier for these fixtures. Read work reserves a serial lane at 10 ms per lookup with 16 ms of round-trip transport. The original service steps at 10 ms intervals. The new delivery starts after a 4 ms hop and consumes 20 ms per job. For mixed demand the original longest update is 330 ms. The experiment omits the optional Redis branch, treats relationship lookup and merge as supplied work, and includes writes in worker time without contending for the read lane. These are models of a tradeoff, not production benchmarks.

### Does building add choices?

I enumerated 18 combinations per demand pattern. Delivery can cover none, small groups or everyone. Direct reads can cover none, large groups or everyone. The prepared read can be present or absent. Results below collapse layouts with identical timely count, writes, lookups, missing IDs, overlaps and pending work.

| Workload | Distinct measurements | Passing combinations |
|---|---:|---:|
| Quiet desks | 8 | 2 |
| Local desks | 8 | 4 |
| Wire service | 17 | 2 |
| Mixed audience | 18 | 1 |

This is a bounded sample of policy combinations. The two quiet wins include an unnecessary empty inbox read. The four local wins include equivalent filters because every group is small. The mixed workload distinguishes every combination in this sample. The unique winning policy has multiple physical arrangements. Counting arrangements as different architectures would exaggerate the depth.

## Retry safety

Two slots take 1,000 ms per job. The 12 s test includes two distinct purchases for the same customer, a failure before write, a failure after commit and a damaged message. The second workload adds a shard outage until 6 s. A credited order counts once only after confirmation. A damaged order must end in quarantine.

| Change | Observed consequence |
|---|---|
| Confirm before writing, unique insert | Five valid orders credited once. Order 1 disappears on the crash. |
| Confirm after writing, append each time | One duplicate. Order 2 earns 20 points. |
| Insert by group | Just four orders credited once. Reusing a customer key merges distinct purchases. |
| Insert by event ID or event and destination together | Six valid credits, zero duplicates and one damaged delivery quarantined. |
| Outage, two attempts and immediate retry | Five credits. Order 3 exhausts both attempts before the shard recovers. |
| Outage, two attempts and a four-second delay | Six credits and one quarantine in eleven attempts. |
| Outage, three attempts and a four-second delay | All six credits reach storage, but the damaged message is still pending. |

Four out of twelve combinations of attempt limits and delays pass with a stable receipt. Two attempts with four seconds, three with one or two seconds, and six with immediate retries all work. This preserves a real timing choice. Attempt counts and arrival schedules are explicit study fixtures. The original comparison bench retains the original workloads.

A warehouse test gives two depots overlapping delivery zones and checks manifests independently. A metering test retries a 73-unit reading. An append bills 146 units and a unique receipt bills 73. Both reuse the same runner. They are headless fixtures.

## Interface comparison

| Interaction | Benefit seen in the walkthrough | Limitation |
|---|---|---|
| Original campaign controls | Three delivery and read settings express the mixed split quickly. | A setting conceals the expansion into individual jobs. |
| Worker grid | All three boards fit side by side on desktop. Placing Ack before Insert makes the crash boundary visible. | Numbered order wraps across rows. A four-slot query leaves no spare room. |
| Factory floor | Dragging and the left-to-right route make skipped sockets and ordering visible. | Uses more height. The same four sockets constrain each track. No independent spatial routing cost exists. |

A scripted mixed solution used seven placement or swap actions from the starter. The screenshots also include a bypass experiment and Undo. In the retry puzzle the browser needed three edits to move Ack, reject malformed input and insert by ID. One further edit changed recovery timing. Switching the same design between editors preserved the measurements. The floor gives a clearer reading order, but the extra placements in the feed puzzle do not yet create more architectural options than the original three controls.

[Worker grid](construction-images/grid.png) · [Floor](construction-images/mixed.png) · [Phone](construction-images/small.png) · [Outage ledger](construction-images/outage.png) · [Replica comparison](construction-images/replica.png)

![A mixed audience measured on the worker grid](construction-images/grid.png)

## Verification and limits

- Chromium opened all 44 comparison entries and invoked measurement on all 88 goals, including the separate introductory server. This smoke test checks reachability. It does not certify that every passing design can be built using pointer controls.
- The adapter tests replay passing designs for the original installation chapters using fixtures. The 13 host and calendar goals were also exercised through their bench choices. Live migration uses explicit clock steps. The comparison editor omits the full tutorial, progression and resume experience.
- The worker trials covered a bypass, Undo, drag placement, keyboard selection, pause, resume, immediate measurement, a successful mixed graph in both views, an outage failure and a successful retry. Desktop and phone screenshots were checked at 390 and 1,200 CSS pixels with fractional display scales. The 48 × 36 native canvas used approximately 48 × 36 physical pixels at 1.25 DPR and 96 × 72 at 1.5 and 2 DPR. Reduced motion keeps the package position still. The activity light persists for 330 simulated ms for legibility.
- Run `npx vitest run src/lib/construction engine-rules profile-boundary simulation-profiles golden-outcomes` for the targeted suite or `npx vitest run` for all tests. The [paired tests](../../app/src/lib/construction/__tests__/run.test.ts) specify the exact designs. The studio is local, uses the shared engine and shell pace loop and does not write campaign progress.
- No human playtest has taken place. The judgment about readability comes from expert review. For the first human test, counterbalance the order of the two editors. Give both groups the same starter and a practice run. Record time to first useful prediction, extra moves, independent repairs and explanations of a changed workload. Then change the domain and remove hints. Ask which keys should coincide, which resource should saturate and how a failure changes the result. Ask which version they would voluntarily replay. A faster solve with weaker explanations is a poor reason to replace the existing game.
