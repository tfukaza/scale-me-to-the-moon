# Simulation engine

A scenario supplies equipment, initial state, offered work, timed changes and customer promises. The world runs that work in simulated milliseconds. A renderer samples the resulting state. A benchmark advances the same scenario without a renderer.

## Execution

| Responsibility | Implementation | Contract |
| --- | --- | --- |
| Time, event ordering, IDs and seeded draws | `game/world.ts` | At equal times commands run first, followed by deliveries, deadlines and observations. Events within one phase are FIFO, including new events scheduled by a handler. |
| Campaign and workshop playback | `game/runtime.ts`, `campaign/experiment.ts` | Recipes define the interval, duration and timed actions. Stepping, fast-forward and replay use the same handlers. |
| Fixed-interval components | `game/runtime.ts` | Installed systems can run at the start or end of an interval. Each installation declares its time unit. |
| Public web requests | `factory/request-path.ts`, `factory/web-requests.ts` | A request reserves installed cable capacity, enters a machine and runs its operation. Cache misses, storage reads, edits and acknowledgements retain the request and dataset identity. |
| Equipment capacity | `factory/machine-service.ts`, `factory/database-pool.ts` | Dedicated processors queue work FIFO. An allocated worker pool spends its grant for the interval. Leased database connections have a hold time and wait limit. |
| Replies in transit | `game/return-delivery.ts` | Reserve one return leg, then recheck the installation and endpoint at arrival. An intermediate reply can resume work at the calling app after a cache miss. |
| HTTP services and bounded bursts | `factory/http-service.ts`, `campaign/network-lessons.ts` | HTTP requests use installed links, processors and return paths. The burst workload spends a byte budget on 8-byte transmissions and shares CPU time across admitted requests. |

A router is optional. A client with a direct serving path can complete a request. Installing a router adds a hop with capacity, latency and a point where traffic can fail. The API gateway lesson measures whether an HTTP request actually reached the service that owns its endpoint. The backbone lessons model DNS authority, cached addresses and reachable transit separately.

## Scenario inventory

| Playable family | Workload and equipment | Headless and recovery entry points |
| --- | --- | --- |
| Campaign scenarios and workshop exercises | `campaign/catalog.ts` compiles the mission data against the installed model registry | `mission.start`, `measure`, `resumeRun` |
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

Finite campaign saves contain the mission ID, measurement version, selected design, seed and elapsed time. Loading replays the bounded workload to that boundary, reconstructing in-flight queries, replies and the measurement journal. Older checkpoints without a seed use the original default. An unfinished measurement opens paused at its saved simulation time. Changed model versions use fresh measurements.

## Verification

From `app/`, run `npm test`, `npm run check` and `npm run build`. The campaign replay suite enumerates the live catalog and compares the complete score and evidence after stepped playback, fast-forward and JSON checkpoint recovery. Transport tests exercise direct paths, routers, replaced cables, lost acknowledgements, retries and carried work. The world tests cover FIFO, phase ordering, clock validation, random draws and checkpoint isolation.

Run `npx vitest bench --run src/lib/game/__tests__/world.bench.ts` for fresh-world publishing and Everything Floor timings. These are headless elapsed times and exclude rendering.
