# Campaign workshops and scenarios

**Play Tutorial** teaches the first web request. **Scenarios → New Grad** lists five interactive workshops directly under Workshops, alongside five build challenges. Workshops start from an installed system and guide the player through an observation, a change, and a matched replay. Scenarios start with the customer entry point and leave placement and wiring to the player. The workshops cover PostgreSQL capacity, Redis caching and freshness, cache eviction, FFmpeg worker queues and scheduling, and embedded SQLite. Players can resume a workshop from the title screen.

Junior, Mid-level, Senior, and Staff are marked **Coming soon**. The catalog below includes the planned curriculum for those ranks.

The [campaign playtest report](campaign-playtest-report.md) records the New Grad and Junior findings, replay comparisons, and implemented fixes, along with the earlier Mid-level changes.

| Rank | Systems players work with |
| --- | --- |
| New Grad | Database capacity, hot and cold reads, Redis, eviction, expiry, worker pools, video scheduling, embedded storage and SQLite |
| Junior | App-outage qualification and lease, resource ownership, atomic bids and closing times, acknowledgements and dead letters, public ingress, static assets, shared workers, blog schema design, and link, buffer and CPU sizing under a budget |
| Mid-level | Ordering, fairness, audit readers, reservations, chat history, indexes, replication, read routing, scaling, draining, leases, gateway admission and audience growth |
| Senior | Load-balancer health checks, protected caches, payment retries, Kafka partitioning, offsets, lag, retention and replay, Cassandra partitioning and consistency, and feed fan-out |
| Staff | Kubernetes placement and recovery, DNS and independent transit, telemetry, backup and promotion, object storage, shard routing, durable producers, mirrored settlement and indexed short links |

### Finding a specific system

Choose a difficulty tab in **Scenarios**. **Everything Floor** remains available for experimenting with several systems on one board. Workshops teach backend concepts through interactive examples and changes on the board. Service mesh and service discovery are future topics. They need simulation behavior and a measurable player decision before they become campaign scenarios.

After **Three-tier blog**, compare PostgreSQL tables with referenced or embedded MongoDB documents in **Design the blog schema**. Browse the established blog, replay a read surge, or import 34 posts into a small blog. The results show the keys the query uses, the work needed to maintain the index, and whether publishing and reading meet their deadlines. **Rename a prolific author** reuses the same layouts to show which reads can go stale and how many writes a name change needs. The earlier Redis lessons show latency and freshness together, and The Link Exchange links to the immediate-redirect probe for a secondary lookup.

Junior also lets players replay a workload with the same design. **Size the request path** holds traffic at 16 packets and changes when they arrive. **Share compute with render jobs** moves the web rush earlier to overlap rendering. **Serve static assets at the edge** adds a location with a separate cache and a delayed purge. In **Upload rush**, use the replay button for a side-by-side scorecard of burst and sustained traffic.

### Authoring

Add an experiment in `app/src/lib/campaign/catalog.ts`. A stable ID gives it a permanent scenario URL and workshop progress key. Supply the tier, technology stack, objective, configuration controls, simulated workload duration and measurable targets. The first choice on each control is the starting design. Available recipes open as guided scenarios from the Workshops section of the Scenarios menu.

Grade the customer promises directly. For a scheduling exercise, show each workload’s deadline result. For a capacity exercise, show service and spend together. List secondary effects in `observations` to compare them alongside the current and previous measurements. Increase `gradingVersion` when an older pass would certify a design that falls short of a revised promise. Use `measurementVersion` when the original pass is still valid and the new readout needs metrics absent from older attempts.

A recipe can reference an existing simulation model or supply a typed incident brief containing its own component graph. The graph supports named inputs and outputs, previous-tick feedback, seeded demand, incident timing and customer promises. **Photo wire** combines the public ingress and private storage graphs. A new device belongs in the simulation layer. Its metrics and commands can then be used in multiple recipes.

The engine advances registered systems in order at the start and end of each step. A finite experiment applies due actions before advancing its workload. Interactive measurement and headless scoring advance the same run. Open worlds supply their saved clock to the engine and retain their existing state formats.

Run `npm test` in `app` after changing a recipe. Curriculum tests require a unique URL, a failing starter configuration and a passing design for each scenario. Supply a reference design in the test for large multi-control exercises.

### Redundancy boards

The planned redundancy lineup includes eight buildable challenges and Orbital relay. Junior opens with **Lose an app server**. A read travels from the fiber through a load balancer and an app to storage, then returns along the installed cables. The workshop introduces placement and wiring after the first trip. The independent scenario opens the same tools immediately.

**Trip target** pauses during a 12-second outage. Inspect an example read or write, advance to recovery, or edit the board and replay. **Qualify design** tests each serving target in the brief with the same demand. At least 90% of reads must return the expected version within 200 ms both during the outage and across the run. Writer drills also allow at most two consecutive seconds without an acknowledged write and zero lost acknowledged edits. Results list the worst case first.

Mid-level adds independent ingress paths and replicated reads. DNS cohorts hold their addresses for two seconds. Senior adds probe cadence, removal and recovery thresholds, write acknowledgement and promotion. A confirmed power loss fences the former writer. A live peer behind a broken replication cable cannot acknowledge a synchronous edit. Staff adds a second site and a qualification spanning all four failure classes.

On Everything Floor, **Compare designs** can trip the same machine, cable or site on the live and checkpoint boards. Both report arrivals and replies observed during the interval.
