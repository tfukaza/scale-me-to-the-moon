# Last call at Orbit Works

*Practice lab · Cron jobs*

Can a scheduled job keep a read-only copy current without taking the whole worker? After the shift you should be able to explain how a timer, a batch and a queue each change what a customer sees.

## Pack a job

You run the launch desk at Orbit Works. Crews on the pad can read Redis in time for a departure. Only the factory can reach PostgreSQL. At the first pickup a crew needs the current cone X, nozzle B and tank T blueprints. The copy shelf starts empty.

Cron sends a parcel even when nobody is asking. Fit part stamps to either terminal. Each stamp identifies a row. PostgreSQL chooses the revision when it receives the request. Choose when the first parcel leaves and how often to send another. An empty template parks that terminal. A second terminal can send a different parcel on its own schedule.

Try sending just a cone. A parcel sent at 0 ms reads PostgreSQL at 8 ms. If the engineer edits the master at 100 ms, the worker still publishes the old cone at 156 ms. Read the dispatch, snapshot and delivery in order. Would sending the same parcel twice as often fix that first pickup?

The two terminals share one Node.js worker. Packing a parcel takes 60 ms plus 80 ms per stamp. Four fiber hops add 16 ms to the trip to Redis. Two single requests cost more CPU than one pair. A big batch makes every part wait for the last one. If two snapshots arrive together, one waits its turn. Each crew sees what is on the shelf when its request arrives, 4 ms after setting out.

## First flight

Each second the engineer releases all three blueprints at 100 ms and the crew asks for them at 550 ms. Cover all four pickups with at most 1,320 ms of worker time. Try the installed timer first, or fit your own stamps and schedule. Which revision did the first crew get? Compare when PostgreSQL was read with when Redis changed.

## Split departures

Carry your design over. The nozzle changes at 100 ms of every 500 ms and a crew asks at 370 ms. The cone and tank change together at 240 ms of every second and leave at 600 ms. Deliver all twelve orders with 2,080 ms of CPU. Can a slower part share a faster part’s schedule? Look at what you pay to copy it twice.

## The inspection log

The same terminals now poll job receipts. Each row starts at v1, queued. The cone job advances at 100 ms every second. The other jobs take twice as long per stage. They advance at 100 ms for the nozzle and 240 ms for the tank every two seconds. All three end ready. Each second the cone inspector checks at 410 ms, the other two together at 550 ms. Serve all eight checks with 1,180 ms of CPU. Can a little queueing help you? Compare grouping stamps that change together with grouping stamps that change equally often. Inspect the time the tank actually reaches Redis.

## Author notes

- Recombine the shared clock and reservations, keyed rows, Redis fills, order slips, physical stamps and receipt replay. A shared fixed-rate source emits a fresh copy of a typed request on each tick. The application routes stamped reads, takes snapshots and publishes batches. The profile supplies stock, edits, demand and grades. Keep the same controls for all three goals.
- These are short deterministic lab schedules. A timer can emit while its previous job is still active. Fixed rate here means no skipped ticks or automatic retries. The four-second cutoff stops new jobs. Drain and bill all admitted work. Upstream releases are supplied commits, including the job stages. The timer cannot complete a job by polling. Redis keeps the last published copy per address for this shift.
- [Scheduler interview prompts](https://www.starinterview.io/practice/system-design/job-scheduler) raise the distinction between triggering and executing work. [Google SRE](https://sre.google/sre-book/distributed-periodic-scheduling/) discusses missed and duplicate launches, while [Kubernetes CronJob documentation](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/) gives examples of overlap policies. This exercise isolates timing and contention. Its subsecond rates are game settings with no claim about supported cron syntax, precision or delivery guarantees.

## Playtest notes and solutions

[Play First flight](http://127.0.0.1:5197/preview/pallet-works?chapter=cron-jobs) · [Split departures](http://127.0.0.1:5197/preview/pallet-works?chapter=cron-jobs&goal=2) · [The inspection log](http://127.0.0.1:5197/preview/pallet-works?chapter=cron-jobs&goal=3)

The most useful result came from the last two runs below. Moving a dispatch later removed **70 ms of queueing** at the same CPU cost. It also moved the first tank publication from 526 to 606 ms. The inspector looked at 554 ms. Two inspections now missed their stage.

Each entry gives the stamps, the first dispatch and the period, in simulated milliseconds. A dash parks a terminal. Each pickup requires every requested revision. Only the initial conditions, timed changes and customer orders vary across goals. The player can swap A and B in each winning design.

| Goal | A | B | Current | CPU (ms) | What happened |
| --- | --- | --- | ---: | ---: | --- |
| 1 | XBT +0 / 1000 | — | 0/4 | 1200 | Read v1 at 8, published at 316 after the edit at 100. |
| 1 | XBT +300 / 1000 | — | 0/4 | 1200 | Correct revision reached Redis at 616. First lookup was at 554. |
| 1 | XBT +150 / 1000 | — | 4/4 | 1200 | Batched all three and paid one setup per round. |
| 2 | XBT +150 / 1000 | — | 0/12 | 1200 | A nozzle reached Redis late and the other two were read too early. |
| 2 | B +150 / 1000 | XT +300 / 1000 | 8/12 | 1440 | Every other nozzle revision was skipped. |
| 2 | B +150 / 500 | XT +300 / 500 | 12/12 | 2880 | Copied eight unchanged rows. Exceeded the budget. |
| 2 | B +150 / 500 | XT +300 / 1000 | 12/12 | 2000 | Separate timers tracked two different rates. |
| 3 | B +150 / 500 | XT +300 / 1000 | 4/8 | 2000 | The cone receipt arrived too late. |
| 3 | X +150 / 1000 | BT +300 / 1000 | 8/8 | 1440 | Every second BT job repeated a whole batch. |
| 3 | X +150 / 1000 | BT +300 / 2000 | 8/8 | 1000 | Grouped by update rate. |
| 3 | XB +150 / 1000 | T +300 / 2000 | 8/8 | 1160 | Grouped by release time. Two nozzle reads repeated. |
| 3 | XB +150 / 1000 | T +450 / 2000 | 6/8 | 1160 | Eliminated the queue but missed the inspector. |

At seed 7143, enumerating both terminals' eight masks, four offsets and three periods yielded **24, 2 and 4** passing settings out of 9,216 per goal. After removing terminal swaps and parked controls, that is **one, one and two** schedules. No passing setting carries a win to the next goal. The third goal originally had one solution. We gave the cone inspector an extra 60 ms and raised the cap by 100 ms to admit a second tradeoff. The earlier passing build still fails both promises. This measures the design space. Human difficulty remains untested.

The [source](../../../app/src/lib/game/resources/cron.ts) can copy any existing CRUD template. The [lab application](../../../app/src/lib/pallet/works/scheduled-reads.ts) exposes stamped reads on a fixed route. The [profiles](../../../app/src/lib/pallet/works/cron-jobs.ts) supply committed versions and independent expected shipments. These are simplified materialization and polling workloads. They assume predictable edits and a cache that holds every row. They do not model a scheduler outage, exactly-once effects, interactive write authoring or arbitrary cron expressions.

The browser review found three ambiguous explanations. A stamp appeared to carry a specific revision, a missing row did not say when it eventually arrived, and an over-budget run pointed to the first useful job. The replay now distinguishes stamps, publications and crew deliveries. The final review can look ahead from a missed pickup and report the actual later fill. A cost failure highlights a repeated batch when available. Select a time on either terminal to trace one parcel, or use the arrows to step through dispatch, publication and pickup.

Reproduce from the isolated worktree with the study server on port 5197.

```sh
(cd app && npm run check && npx vitest run --maxWorkers=4)
node tools/art/lunar/verify-cron-jobs.mjs
```
