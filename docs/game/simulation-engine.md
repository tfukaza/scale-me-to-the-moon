# Simulation engine

A scenario supplies equipment, initial state, offered work, timed changes and customer promises. The world runs that work in simulated milliseconds. A renderer samples the resulting state. A benchmark advances the same scenario without a renderer.

## Execution

| Responsibility | Implementation | Contract |
| --- | --- | --- |
| Time, event ordering, IDs and seeded draws | `game/world.ts` | At equal times commands run first, followed by deliveries, deadlines and observations. Events within one phase are FIFO, including new events scheduled by a handler. |
| Campaign and workshop playback | `game/runtime.ts`, `campaign/simulation-profile.ts` | Profiles prepare a component, interval, duration and timed actions. Tutorial measurement, installed workshops and worksheets use the same run builder. Stepping, fast-forward and replay use the same handlers. |
| Fixed-interval components | `game/runtime.ts` | Installed systems can run at the start or end of an interval. Each installation declares its time unit. |
| Public web requests | `factory/request-path.ts`, `factory/web-requests.ts` | A request reserves installed cable capacity, enters a machine and runs its operation. Cache misses, storage reads, edits and acknowledgements retain the request and dataset identity. |
| Equipment capacity | `factory/machine-service.ts`, `factory/database-pool.ts` | Dedicated processors queue work FIFO. An allocated worker pool spends its grant for the interval. Leased database connections have a hold time and wait limit. |
| Request stages | `game/request-stages.ts`, `campaign/depth-capacity-packets.ts` | `LinkTransmitter` sends one packet at a time at its bandwidth behind a fixed send buffer; a packet holds its buffer slot until its last byte is on the wire, and a full buffer drops new arrivals. `ThreadPool` serves one request per thread in arrival order and refuses arrivals past its admission limit (running plus waiting). The Size the request path model records every exposure into `Traffic` (buffer stay, a leg lasting its real transmit time, server stay, reply) and reports `FloorState.slots`, which the floor draws as a row of slot outlines under each machine: bright service slots (the wire, the threads), dim waiting slots, and a red flash for a drop. |
| Database connections (factory web engine) | `factory/connection-pool.ts`, `factory/engine.ts` | Every caller keeps a pool per database: Node.js 10 connections per level, read-through caches the same, PgBouncer its Server connections setting (default 20). A query borrows a connection for its time at the database, including its queue wait. Connections open lazily and stay open. A database refuses a new connection past `max_connections` (default 100), and each busy backend beyond 5 per capacity level slows every query by 5%. A database runs on 2 CPU cores per capacity level (`Processor.lanes` in `machine-service.ts`): one query per core, at the machine's rate divided across its cores, so full-load throughput is unchanged but fewer busy connections than cores leave cores idle, and scaling up adds cores rather than shortening a single query. `DatabaseWindow` records asked, answered, core time and query speed per second; the engine keeps the worst of each across the surge (`databasePeaks`) and reports `dbLowestSpeed`, `dbPeakCoresBusy`, `dbPeakAsked` and `dbPeakAnswered`. Storage compaction (`diskPressureSlowdown`) halves a database's speed. `redundancy/trial.ts` still runs databases as one serial queue. Cache-aside Redis hits never borrow a connection. Offers can add a `rush`, a burst at the start of each surge. |
| Cache reads and writes (factory web engine) | `factory/web-requests.ts`, `factory/topology.ts` (`CacheWrites`), `factory/records.ts` | Reads are cache-aside (the app fetches misses and fills the cache asynchronously; campaign Redis) or read-through (a cache cabled to a database fetches its own misses). A cache's `cacheWrites` policy decides what an edit does. `around` (default): the edit goes to the database only and the copy lives out its TTL. `invalidate`: after the commit the app sends a delete to the cache; the reply does not wait, and an in-flight fill can still restore an old copy. `through`: the edit refreshes the copy before it is acknowledged: a read-through cache commits through itself, a cache-aside app sets the copy after the commit. `behind`: the cache acknowledges at once, holds the edit (coalescing repeats of a key) and writes it to the primary every `flushMs` (default 1 s); the database stays behind until then. Flush writes travel the cache's cables but are not charged database service time. A cache that is offline or removed restarts empty and loses unwritten edits; a lost edit during a surge fails it. Not modelled: refresh-ahead, request coalescing on misses, cache warming. |
| Replies in transit | `game/return-delivery.ts` | Reserve one return leg, then recheck the installation and endpoint at arrival. An intermediate reply can resume work at the calling app after a cache miss. |
| HTTP services and bounded bursts | `factory/http-service.ts`, `campaign/network-lessons.ts` | HTTP requests use installed links, processors and return paths. The burst workload spends a byte budget on 8-byte transmissions and shares CPU time across admitted requests. |

A router is optional. A client with a direct serving path can complete a request. Installing a router adds a hop with capacity, latency and a point where traffic can fail. The API gateway lesson measures whether an HTTP request actually reached the service that owns its endpoint. The backbone lessons model DNS authority, cached addresses and reachable transit separately.

## Traffic record and playback

Every dot on the floor is a real request, job or message. Models record movement into the shared `Traffic` class (`game/traffic.ts`); the floor plays that record back and never changes it. Recording never changes an outcome: tests check that a run sliced into 50 ms steps grades exactly like a run stepped in whole seconds.

| Piece | Implementation | Contract |
| --- | --- | --- |
| Movement record | `game/traffic.ts` (`Traffic`) | A **leg** is one cable crossing (`from>to`, sent `t0`, delivered `t1`, reply or not). A **stay** is time at a machine: waiting (`arrive`→`start`) then service (`start`→`end`); `waitsAt` names the machine whose pool it waits on, and `rejected` marks a refusal. `end(id, at, lost)` cuts a lost packet short. `enqueue`/`dequeue` record queue membership. `trip`, `visit` and `stayBefore` serve models that decide a whole path at once or only know departure times. Background messages (fills, flushes, replication) get negative ids so customer ids stay unchanged. Entries are pooled, pruned 2.5 s behind the model's clock and capped. |
| Meters | `Traffic.count`, `countReply`, `roll` | Per-cable counts for the last interval, published on `roll()`. `flow`/`replyFlow` in every `FloorState` read these, so tutorials, inspectors and WebMCP keep one source. |
| Shared recording points | `factory/web-transport.ts`, `factory/engine.ts`, `redundancy/trial.ts`, `factory/http-service.ts`, `factory/field-db/storage.ts` (`DatabaseDisk`), `factory/request-links.ts` (`traverse`), `factory/city/traffic.ts` | Every model that sends through these gets real packets without its own code. |
| Model-specific producers | `campaign/job-network.ts`, `depth-transactions/recovery.ts`, `event-delivery.ts`, `depth-transactions/market.ts`, `factory/access-session.ts`, `campaign/storage-network.ts`, `factory/link-exchange.ts`, `factory/video.ts`, `factory/scaling.ts`, `factory/sandbox.ts` | Each records its items with the times its own model computes. |
| Sub-second stepping | `game/second-slices.ts` | A per-second model opens a second, runs its event world part-way and closes the second at its boundary. Event order is unchanged. Checkpoints are valid only between seconds (`Factory.checkpoint` throws mid-second). |
| Pace | `game/pace.ts`, `SimulationPlan.pace`/`speeds`, `SimulationComponent.timing` | Pace is profile data: simulated ms per real ms at 1×. Web plans use `webTiming` (50 ms steps, 1/64 pace, 1×/4×/16×/64×/256×): at 1× a request takes about a quarter second to cross a cable, 0.7 s in an app server and 2 s in a database, 64× is real time and 256× is one simulated second per 250 ms. Job and stream plans use `jobTiming` (pace 1). Plans without a pace keep interval/250. `PaceClock` skips ahead while nothing is on the floor. |
| Host loop | `ui/pace-loop.ts` | One requestAnimationFrame loop advances the model to cover the playhead and notifies the UI at most every 100 ms. |
| Playback | `factory/traffic-playback.ts` | A leg is a dot travelling along its cable from sender to receiver; a crossing too quick to see is stretched to about 170 ms of real time, and the packet's dot at the machine appears when the travelling dot lands. A cable draws at most about six travelling dots per direction; a busier one draws a steady share, and past eight packets per dot it only glows. The glow is dim (alpha at most 0.35) and follows the crossing rate over the last 130 ms, so it never flashes. A stay is a dot at its machine: rejected, then in service, then waiting (dimmed), at most eight, then a count. Machines that report limits draw slot rows that their packets fill. Reduced motion draws dots at machines only. Packet `kind` and `key` are recorded for later per-key colours and queue line-ups. |

Not yet recording: the Everything Floor's scenario racks and district trials (`floor/*-district.ts`) still publish counts, so their cables show meter activity but no packets.

## Scenario inventory

| Playable family | Workload and equipment | Headless and recovery entry points |
| --- | --- | --- |
| Workshop chapters | Chapter data (`chapters.ts`) defines each rank's chapters, their order and workload IDs. The installed profile registry covers all four ranks and binds equipment, graded demand, practice variants and targets. | `installedMission`, `starterInstallation` |
| Queued deliveries | `game/work-queue.ts` selects eligible jobs using FIFO, strict priority or weighted dispatch. `campaign/job-network.ts` supplies the connected consumers, delivery attempts and destination effects. | `WorkDispatcher.take`, `JobNetwork` |
| Single-processor service | `game/service-queue.ts` handles FIFO waiting and completion. Blog data supplies arrivals, service costs, record updates and freshness grading. | `ServiceQueue`, `blogSimulation` |
| Campaign scenarios and workshop exercises | `campaign/catalog.ts` holds each recipe's policies, targets and timed actions. `campaign/installed-profiles.ts` binds every recipe to the installed floor and the model registry. | `installedMission`, `measure` |
| Publishing contracts, fiber and tutorial | Factory, public ingress, records, web requests and dedicated processors | Factory measurement, fault forecasts and checkpoints |
| Service growth (standalone Sandbox disabled in v0.1) | Public web requests, per-app worker grants, database pools, render jobs, click ledger and fault schedule | Sandbox ticks, wave qualification and save restoration |
| Incident Lab and compound recovery | Component circuit with a workload, installed dependencies and measured promises | Incident trial and seeded design comparisons |
| Redundancy | Public ingress, health probes, installed request paths, replication acknowledgements and promotion | Practice and qualification use the same trial for each target and onset |
| Everything Floor | City operations, regional links, independent scenario racks and reporting paths | City snapshots and per-rack replay of timed edits |
| Access, field databases and Link Exchange | Policy checks, partitioned storage, queued work, commits and client receipts | The standalone session also drives its floor bay and benchmark |
| Scaling, cluster, render, queue, clickstream and history | Installed compute, workers, ordered queues, private channels and consumer state | Each trial supplies the standalone, campaign or floor views that expose it |
| Guestbook, embedded blog, three-tier blog and HTTP gateway | Native HTTP services in campaign and Everything Floor bays | Readbacks begin after the client receives its write acknowledgement. Gateway scores observe the service that received each request. |

The core service on the Everything Floor and each installed bay have separate request state. The site supplies power and carries their telemetry. Cutting a reporting cable can stop reports while the bay continues to serve requests.

## Saving and replay

Use `advanceBefore(t)` at an editable boundary. It leaves deliveries at exactly `t` pending so that a cut or repair issued at that boundary takes effect first. Use `advanceTo(t)` to settle events through `t`.

State-based worlds checkpoint their clock, next ID, random state, event queue and component data. The open-world save adapters preserve installation IDs, pending requests, storage and resource reservations in their existing JSON formats. Sandbox translates older in-flight jobs when they reach the dispatcher. A cable replacement gets a new identity even if it connects the same endpoints.

Finite campaign saves contain the mission ID, measurement version, selected design, seed and elapsed time. Loading replays the bounded workload to that boundary, reconstructing in-flight queries, replies and the measurement journal. Older checkpoints without a seed use the original default. An unfinished measurement opens paused at its saved simulation time. Changed model versions use fresh measurements. The installed-profile suite checks recovery for every ranked chapter goal and each offered variant.

## Verification

From `app/`, run `npm test`, `npm run check` and `npm run build`. The installed-profile suite replays every ranked chapter goal to its save boundary and compares the complete score and evidence with an uninterrupted run. Transport tests exercise direct paths, routers, replaced cables, lost acknowledgements, retries and carried work. The world tests cover FIFO, phase ordering, clock validation, random draws and checkpoint isolation.

Run `npx vitest bench --run src/lib/game/__tests__/world.bench.ts` for fresh-world publishing and Everything Floor timings. These are headless elapsed times and exclude rendering.

### Golden outcomes

The golden suites fingerprint every simulation so that a refactor can prove it changed nothing. A fingerprint folds in the metrics at every step, every packet movement in the order it was recorded and the final score. The results are stored in `__tests__/golden/*.json` next to each suite.

| Suite | Covers |
| --- | --- |
| `factory/__tests__/golden-factory.test.ts` | The web engine: every offer on eleven designs and two seeds, every finished request, and the fault cases |
| `campaign/__tests__/golden-outcomes.test.ts` | Every installed level in all four ranks, on its starter floor and its known passing floor, for each workload variant and two seeds |
| `campaign/__tests__/golden-models.test.ts` | Every recipe's model across its policy choices, with pass or fail for each design |
| `factory/__tests__/golden-standalone.test.ts` | Sandbox, the Everything Floor and its district drills, the Incident Lab, the tutorial and open-ended live play, including a save and reload mid-run |

A change that is not meant to move numbers must leave these files untouched. A change that moves a level's numbers updates the files with `npx vitest run -u`, bumps that level's grading version and states the reason. In the model matrix the pass and fail columns should survive such a change even when the fingerprints do not.
