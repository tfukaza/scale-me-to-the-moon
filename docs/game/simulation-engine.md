# Simulation engine

Every level runs on one engine, plays from one record and is drawn by one painter. This page says where each part lives and how to add to it.

## Three responsibilities

Follow [Every puzzle uses the same rules](../../AGENTS.md#every-puzzle-uses-the-same-rules) for every change, including a fix requested for one level.

1. **The engine** owns simulated time, seeded draws, machines, queues, storage, failures and the meters. The same machine given the same requests under the same conditions behaves the same on every floor.
2. **A request class** says what a kind of request asks for: its operation, rate, size, keys and promise. It is data in [`workload.ts`](../../app/src/lib/game/service/workload.ts).
3. **A level** supplies the starting floor, the building palette, the request classes, a timeline of events and the promises. It is data in [`campaign/`](../../app/src/lib/campaign/level.ts) and nothing in the engine reads its name or story.

| If the request changes… | Change… |
| --- | --- |
| How many requests arrive, what fails and when, what the player may build | The level's classes, timeline and palette |
| What a kind of request does on its way through the floor | A request class field, read by a station |
| How a machine serves, queues, stores or fails | The station or resource, once, for every floor |
| What the player is promised | A goal on a shared meter |
| How the player sees something | The painter, reading what the engine recorded |

When a level needs behavior the engine lacks, add it to the engine as a station, a resource, a timeline event or a meter, and show it working with a small synthetic floor in the engine test.

## Folders

| Folder | Holds | May import |
| --- | --- | --- |
| [`game/`](../../app/src/lib/game) | The simulation. No DOM, no canvas, no Svelte. | Itself |
| [`floor/`](../../app/src/lib/floor) | Drawing. Reads the floor, the board and the traffic record; changes none of them. | `game/` |
| [`ui/`](../../app/src/lib/ui) | Svelte: the window kit, the campaign page and its panels, the menu. | `game/`, `floor/`, `campaign/` |
| [`campaign/`](../../app/src/lib/campaign) | Levels and chapters as data. | `game/` types |
| [`audio/`](../../app/src/lib/audio) | Music and cues. | Nothing |

Inside `game/`:

| Part | Files | Role |
| --- | --- | --- |
| Clock | [`world.ts`](../../app/src/lib/game/world.ts), [`engine/engine.ts`](../../app/src/lib/game/engine/engine.ts) | The event queue, ids, seeded draws and checkpoints. Events at one time run in a fixed order, so a run replays exactly. |
| Service | [`service/engine.ts`](../../app/src/lib/game/service/engine.ts) | `Factory`: the running service. It starts each class's requests, hands every arrival to its machine's station and records what moved. |
| Stations | [`engine/station.ts`](../../app/src/lib/game/engine/station.ts), [`stations/`](../../app/src/lib/game/stations) | What each kind of machine does with a request: `admit` reserves its service or refuses, `serve` acts when the work is done, `returned` handles a reply on its way back, `receive` takes fills and flushed writes, `wake` runs timed work, `powerLost` drops what was in memory, `edited` drops what a machine changed in place can no longer hold. |
| Resources | [`resources/`](../../app/src/lib/game/resources), [`service/`](../../app/src/lib/game/service) | Shared state the stations reserve: processors, connection pools, job queues, worker slots, row locks, caches, rows and statements, and the customers who judge replies. Each is plain data saved with the run. |
| Placeables | [`placeables/`](../../app/src/lib/game/placeables) | Buildings, modules and cables: the catalog of types and the `Floor` that checks every change. |
| Live service | [`live/`](../../app/src/lib/game/live) | The level as a running service: the floor bridge, the world, the timeline, the meters and the streak. |
| Record | [`traffic.ts`](../../app/src/lib/game/traffic.ts) | `Traffic`: every cable crossing (`legs`), every stay at a machine (`stays`) and every walk across a platform's modules (`walks`). The painter draws from this and nothing else. |

`npm run check` runs [`dead-code.mjs`](../../app/scripts/dead-code.mjs). It fails when a source file is not reached from a page or, for simulation files, from the engine test. Its `pending` list names mechanisms that are kept but not yet run by the live service (see [Not yet on the floor](#not-yet-on-the-floor)).

## Placeables

Every thing the player places is a placeable: a building, a module on a server platform, or a cable.

| Part | File | Role |
| --- | --- | --- |
| Definitions | [`defs.ts`](../../app/src/lib/game/placeables/defs.ts) | `WorldPoint`, `BuildingDef`, `ModuleDef`, `CableDef` and the `FloorRecord` save format. Positions are deck tiles plus height in art pixels. |
| Catalog | [`catalog.ts`](../../app/src/lib/game/placeables/catalog.ts) | The one table of types: a building's name, roles, footprint, ports, art, badge and shop entry; a module's name and service time. |
| Entities | [`entities.ts`](../../app/src/lib/game/placeables/entities.ts) | `Building`, `Platform` (a building with a module deck), `Module` and `Cable`. A building's numeric `settings` are its controls; a module's or building's `config` (`PartConfig`) holds what it asks or picks out. |
| Floor | [`floor.ts`](../../app/src/lib/game/placeables/floor.ts) | The only way to change a floor: `place`, `move`, `remove`, `mount`, `unmount`, `connect`, `disconnect`. Footprints collide; a cable needs an output that matches an input. `LiveFloor` adds `configure` (a part's `config`) and `move` for a module (`Platform.move` keeps its id and config, so the cables plugged into it follow). |
| Engine kinds | [`engine-kinds.ts`](../../app/src/lib/game/placeables/engine-kinds.ts) | The machine kinds the engine runs: price, capacity and which kinds a cable from each may feed. A catalog building names one in `shop.kind`. |
| Ports | [`ports.ts`](../../app/src/lib/game/placeables/ports.ts) | Where a cable plugs in. On a server platform a cable's `ports` name the module it plugs into: an Ethernet module for a cable coming in, a Query for one going out. `plug` picks one when a cable is laid, `portOf` finds it, and lifting a connector unplugs its cables. Cables into a Trigger need no connector. |

### Building settings

A setting is a number on a building, changed with `LiveFloor.set`. [`floor-board.ts`](../../app/src/lib/game/live/floor-board.ts) turns settings into the machine the engine runs.

| Setting | On | Meaning |
| --- | --- | --- |
| `level` | Any | Its tier: capacity and rent scale with it. On a server platform it is the CPU speed. |
| `storeys` | Server platform | How many decks of its modules it stacks, 1 to 4. Each runs its own trays; a deck after the first costs half the platform's rent. |
| `poolSize` | Server platform | Maximum open connections to each directly connected PostgreSQL database. Defaults to 10, adjustable from 1 to 100 across all decks and Queries. |
| `maxConnections` | PostgreSQL | Server limit shared by all callers. Defaults to 100 and counts idle connections too. |
| `autoscale` | Any | The highest tier the scaler may raise it to. |
| `spot` | Any | Rented as spot capacity: cheaper, and a `reclaim` event takes it away. |
| `weight` | Public fiber | Its share of new DNS answers. 0 drains it. |
| `capacity`, `deliveries`, `retryMs` | Job queue | How many jobs may wait, how often one is handed out, and the delay before it is handed out again. |
| `index:<column>` | Database | An index on that column. |
| `shard` | Database | It holds one shard of its table. |
| `readOnly` | Database | It answers reads and refuses saves; only a trigger's versioned UPSERTs and snapshots change its rows. |
| `snapshot` | Trigger | 1 (the default): before sending changes to a newly cabled database, send it every row the source holds. |
| `every` | Cron | Seconds between runs. |
| `above` | Trigger | Waiting requests at a building it listens to that count as busy (10 when unset). |
| `ttl` | Cache | Seconds a copy stays fresh (8 when unset). |
| `entries` | Cache | How many copies it holds; past that the least recently used goes (32 when unset). |

### Part settings

A `config` (`PartConfig` in [`defs.ts`](../../app/src/lib/game/placeables/defs.ts)) is set with the `configure` command on a fitted module or a building. `statement` is what a Query or a Cron asks a database, and `page` has a Query fetch the whole page; `endpoint` is the request a Cron or Trigger sends a server platform, Router or load balancer. `on` is the event a Trigger reacts to. `routes` (below) is where a Router module, a Router building or a data router sends each request, and `length` is a Router module's length in cells.

**Route rules** ([`resources/route-rules.ts`](../../app/src/lib/game/resources/route-rules.ts)). `{ [outlet]: Condition[] }`: for each outlet, by name, the conditions a request must all pass to leave by it (the same `Condition`s a statement's WHERE uses). A request goes, in turn, to the outlets whose conditions it passes, so two outlets with the same conditions share those requests round robin. A request that passes no outlet's conditions is the rest: it goes, in turn, to the outlets with no conditions. No conditions at all is round robin. A condition tests a request field (`requestField` in [`service/workload.ts`](../../app/src/lib/game/service/workload.ts)): `endpoint`, `verb`, `key`, `customer`, `loaded`, `result` (how its last Query ended, below), or a column of the row it carries; a data router also tests `table`. Outlets are a module's numbered outlets (`'1'`, `'2'`, ...) or the ids of the buildings a Router building is cabled to; conditions left on any other name are ignored. The turn is kept per Router with `k.cursor`, in the saved state. A request stays with the outlets whose conditions it passes even when none can take it (no belt on a module's outlet, no ready machine): the module then stops the tray (`no-route`) and the building answers 503, and so does a request that is the rest when every outlet has conditions. A load balancer (NGINX) takes no rules: it sends each request to the next ready machine.

## Rows, statements and customers

A level declares its `tables` ([`resources/statement.ts`](../../app/src/lib/game/resources/statement.ts)): a name, a key column, an optional owner column, value columns and about 256 rows, seeded deterministically. On a floor with tables each PostgreSQL holds the table named by the Queries that ask it, and the same table on two databases is the same data set.

**Statements.** `{ verb, table, where?, limit? }`. `where` is a list of conditions (`{ field, op, value }` or `{ field, op, from }`, with `from` a request field), all of which must hold; `holds` evaluates one. `select` reads the rows that pass them, up to `limit`: a seek when one condition is `=` on the key or an indexed column, else a scan of the whole table; `insert` saves the row the tray carries: the customer's, or the one the last Query brought back; `apply` is an UPSERT that ignores a version no newer than the stored one, so a late or repeated copy never moves a row backwards; `delete` removes the row by key, leaving a tombstone a later select misses, and raises `change` like any save. A statement for a table the database lacks is refused, and so is a Query with no statement on a floor with tables. The database station runs it on real rows and the reply carries the row (`Trace.result`).

**Where a statement goes.** A save goes to the writable database its Query reaches. A read goes in turn to every database that holds the same data set: the writer and its read-only copies. Nothing in the engine knows that one database copies another; a copy is current only because a trigger keeps it so.

**Customers.** A level declares `users` (`count`, `slots`; [`service/users.ts`](../../app/src/lib/game/service/users.ts)). Each arrival of a class with an `endpoint` and a `table` is one customer: in a table with an owner they save into their own rows in turn and read them back; in one without, they use any row. A customer accepts a reply only if a save was committed, or a read brings back the row asked for with the values of the last save acknowledged before the read was sent. A rejected reply sets `Trace.wrong`, counts in the `wrong` meter, and breaks the promise for that request. `problems()` on the meters says why promises broke, by endpoint.

## Query outcomes and caches

**Outcome.** Every Query ends `ok` or failed, and a failure has a kind (`Trace.outcome`, the `outcomes` list in [`service/workload.ts`](../../app/src/lib/game/service/workload.ts)): `miss` (no such key, or it expired), `busy` (a full queue or pool), `timeout` (a lock or patience ran out), `down` (no power, or nothing ready to ask) or `refused` (read-only, unknown table, a save with no row). The store sets it on its reply (`k.path.reject`, or `k.path.refuse` for a machine already down, whose reply crosses nothing). An ok tray leaves the Query by its found lift; a failed one by its failed lift, with the failure cleared and its reason kept as the tray's `setback`, so a Router module can test `result` and send a miss on to another Query. With no belt on the failed lift the request ends at the Query with its reason. An empty tray that reaches a Reply ends with the setback as its reason.

**A cache only answers.** Redis runs the statement it is sent: `select` hits or misses by key; `insert` and `apply` (which keeps a newer copy) SET the row the tray carries; `delete` drops the key. A Query with no statement selects for an empty tray and SETs a loaded one. Copies expire after `ttl` and the least recently used go past `entries`, each raising `expired` or `evicted`. Nothing fills a cache by itself: whoever calls it does, as in real backends. A Query cabled to a cache and to databases asks them in turn, as with any several stores.

**Patterns the player builds** (`cacheAsidePlatform` in [`placeables/layouts.ts`](../../app/src/lib/game/placeables/layouts.ts) fits the first on a starting floor):

- *Cache-aside read*: a Query asks Redis; ok goes to the Reply; the failed lift goes to a Router that sends `result = miss` to a Query on PostgreSQL, then to a Query that SETs the row in Redis, then to a Reply; other failures go to a Reply with nothing to send.
- *Invalidate on write*: a Query saves to PostgreSQL, then a Query DELETEs the key from Redis. Without it, readers see the old copy until it expires, and customers mark those replies wrong.
- *Change data capture*: a Trigger on PostgreSQL's event cable, cabled to Redis, applies every change there.
- *Warming*: a Cron sends a statement to Redis on a schedule.

**Balance and visibility.** The platform does the work of every module a tray crosses, so caching moves load off the database and onto the platforms and Redis. A miss walks three Queries and is slower than asking PostgreSQL alone; a hit is faster and costs the database nothing. A cache pays off for hot keys, expensive reads and a loaded database, and loses for keys spread wider than `entries`, data that changes often, and a cold start. Latencies are compressed so every stop stays visible beside a 4 ms hop (a Query module takes 5 ms, Redis about 3 ms, a PostgreSQL read about 33 ms); capacities and prices keep their real ratios, since they carry the tradeoff.

## Sources and events

Three things send packets: the public fiber (customers), Cron and Trigger. A packet the backend makes for itself is an internal trace with a `source` and a `depth`. A Cron's or Trigger's job (`sendJob`) goes to each building it is cabled to: its `endpoint` to a server platform, Router or load balancer, its `statement` to a database or data router.

- **Cron** ([`stations/cron.ts`](../../app/src/lib/game/stations/cron.ts)) runs every `every` seconds, on whole seconds.
- **Event cables.** Any cable into a Trigger is an event cable, from any building, and plugs into a server platform's frame without an Ethernet module or a Query. `Connections.listeners` keeps these apart from request routes, so nothing sends requests down them.
- **Events.** A database raises `change` for every row it saves or lands (`raiseChange`); a cache raises `expired` or `evicted` for each copy it discards (`raiseEvent`). Both are sent only when a trigger listens. Each second a Trigger also checks every building cabled into it: `down` and `up` when it loses or regains power, `busy` and `calm` when the requests waiting at it reach or fall below `above`. What it last saw is saved in its memory (`MachineState.seen`); the first look only notes it.
- **Trigger** ([`stations/trigger.ts`](../../app/src/lib/game/stations/trigger.ts)) set to an event (`on`) sends its job each time it happens, about the event's row or else its own run count. Unset, it copies each changed row to the databases and caches it is cabled to as an `apply` (a deleted row as a `delete`); with `snapshot` set, a newly cabled database first receives every row the source holds (`MachineState.synced`).
- **Chain cap.** A request a trigger sends because of an event is one level deeper than what caused it; past `triggerChainCap` (8) it fails with that reason, so a ring of triggers stops.

**Routing rules.** A Router building ([`stations/forwarder.ts`](../../app/src/lib/game/stations/forwarder.ts)) sends each request by its route rules to the machines that may take it in turn, and answers 503 when none of them is ready. A data router (Pgpool-II, [`DataRouterStation`](../../app/src/lib/game/stations/pooler.ts), `viaRouter` in [`stations/routing.ts`](../../app/src/lib/game/stations/routing.ts)) picks the database for each query by the same rules, so a save the rules send to a read-only copy is refused there.

A read-only copy is an ordinary PostgreSQL with `readOnly` fed by a trigger. Its lag, stale reads and lost changes come from real packets on real cables.

## Live service

A level starts when it opens, plays at 1× and never ends. The player builds while it runs, and wins by keeping every promise at once for an unbroken stretch.

| Part | File | What it does |
| --- | --- | --- |
| Floor bridge | [`floor-board.ts`](../../app/src/lib/game/live/floor-board.ts) | Turns a floor into the board the engine runs: a building becomes a machine, a platform's modules its program, a cable a connection laid the way requests travel. |
| Live floor | [`live-floor.ts`](../../app/src/lib/game/live/live-floor.ts) | Checks each command on the `Floor`, applies it to the running service and journals it. `checkpoint`, `restore` and `replay` reproduce an attempt exactly. |
| World | [`world.ts`](../../app/src/lib/game/live/world.ts) | Runs the service with no end. Every sample it closes the meters, judges the promises, scales machines and puts timeline events in force. |
| Timeline | [`timeline.ts`](../../app/src/lib/game/live/timeline.ts) | Events at fixed times, looped, and random ones drawn from the seed. |
| Meters | [`meters.ts`](../../app/src/lib/game/live/meters.ts) | Shared readings over a trailing window. |
| Streak | [`streak.ts`](../../app/src/lib/game/live/streak.ts) | Counts up while every goal holds and resets when one breaks. |

**Timeline events.** `burst` multiplies arrivals. `outage` takes down a building or a zone. `hotKey` sends a share of a class to one key. `loss` drops a share of what crosses a cable. `reclaim` takes down every building rented as spot capacity.

**Meters.** `uptime`, `satisfaction`, `p95`, `failed`, `stale`, `wrong` (replies a customer refused), `balance`, `revenueRate`, `rentRate`, `profitRate`, `costRate`, `backlog` (jobs waiting), `lag` (age of the oldest waiting job or uncounted view) and `deadLetters` (jobs a queue gave up on, and finished work that never reached its store).

**Scaling.** A building with `autoscale` above its tier follows demand: the scaler smooths how busy it is (its cores; for a job worker its slots; for a server platform its busiest module), asks for a tier that comes online after the level's `scaleWarmMs`, and gives tiers back when the rest would cope. Tiers above the building's own are rented on demand at a premium. Work under way on a worker keeps its slot through the change.

**Names.** A level with `dns` set answers by name ([`public-ingress.ts`](../../app/src/lib/game/service/public-ingress.ts)): it may have several public fibers, each resolver keeps the fiber it was given for the TTL, and a fiber that goes down keeps being sent to by those who still hold its address.

**Pace.** [`pace.ts`](../../app/src/lib/game/pace.ts) sets how slowly simulated milliseconds play: at 1× one simulated ms takes 100 real ms. Pace and speed never change an outcome. Its clock also gives `stageMs`, screen time at 1× (`stageOf`: the playhead over the pace), which every mechanism that only cycles is drawn from, so pause freezes them and a higher speed plays them faster. One loop, `startPaceLoop` in [`pace-loop.ts`](../../app/src/lib/ui/pace-loop.ts), advances the model and calls the painter.

## Request classes

A class is one kind of request. Its `op` picks the path; the other fields are what stations read.

| `op` | Path |
| --- | --- |
| `page` | App server, then the stores its Queries ask (a cache answers only what it is asked). With `write` it saves its record. With `endpoint` and `table` its customers carry rows and judge replies. |
| `segment` | App server, then object storage (or the edge). |
| `upload` | App server transcodes it, or hands it to a job queue when one is cabled; workers store the result. |
| `render` | A job with its own slot time (`workMs`) and lane; with `waits` the sender is answered when it finishes. |
| `view` | Counted on the database row, or appended to an event log that counts in batches. |
| `post` | Copied to `fanOut` feeds: in the request, or as one job a copy through a queue. |

| Field | Read by | Effect |
| --- | --- | --- |
| `rows` | App, database | The page lists several rows. A Query set to fetch the whole page (`page`) asks for them all; a Pack makes them one page. |
| `sources` | App | The page combines records from several stores, each with a Query of its own. |
| `write`, `lockMs` | Database | The request saves, and holds its row lock that long. Writers of one key take turns. |
| `column` | Database | The request finds rows by a column. Without an index on it the database reads the whole table (`keys` rows). Every index costs each write. |
| `hot`, `keys` | Engine | How requests spread over keys. |
| `endpoint`, `table` | Routers, users | The endpoint the request names (`POST /orders`) and the table its customers use. |
| `promiseMs` | Meters | The reply time the customer was promised. |

## What the engine models

| Operation | Where |
| --- | --- |
| Routing, load balancing, health checks | [`stations/forwarder.ts`](../../app/src/lib/game/stations/forwarder.ts), [`service/connections.ts`](../../app/src/lib/game/service/connections.ts) |
| Processors, cores, queue limits | [`service/machine-service.ts`](../../app/src/lib/game/service/machine-service.ts), [`stations/processor.ts`](../../app/src/lib/game/stations/processor.ts) |
| Server platform modules: Ethernet, belts, Router (by rules or in turn), Query (its statement; found or miss), Pack, Splitter, Merge, Reply | [`stations/modules.ts`](../../app/src/lib/game/stations/modules.ts), [`resources/module-grid.ts`](../../app/src/lib/game/resources/module-grid.ts), [`stations/app.ts`](../../app/src/lib/game/stations/app.ts) |
| The platform as a factory: one tray to a module, lines, CPU speed, load | [`resources/deck.ts`](../../app/src/lib/game/resources/deck.ts), [`stations/trays.ts`](../../app/src/lib/game/stations/trays.ts) |
| Database connections, pools, poolers | [`service/connection-pool.ts`](../../app/src/lib/game/service/connection-pool.ts), [`stations/database.ts`](../../app/src/lib/game/stations/database.ts), [`stations/postgres.ts`](../../app/src/lib/game/stations/postgres.ts), [`stations/pooler.ts`](../../app/src/lib/game/stations/pooler.ts) |
| Seek, scan, list reads, index cost on writes | [`stations/database.ts`](../../app/src/lib/game/stations/database.ts) |
| Row locks | [`resources/locks.ts`](../../app/src/lib/game/resources/locks.ts) |
| Records, versions, row values, read copies, stale reads | [`service/records.ts`](../../app/src/lib/game/service/records.ts) |
| Statements on real rows; customers who judge replies | [`resources/statement.ts`](../../app/src/lib/game/resources/statement.ts), [`service/users.ts`](../../app/src/lib/game/service/users.ts) |
| Triggers, events (row changes, power, queue alarms, cache drops), snapshots, chain cap; Cron; route rules and the data router | [`stations/trigger.ts`](../../app/src/lib/game/stations/trigger.ts), [`stations/cron.ts`](../../app/src/lib/game/stations/cron.ts) |
| Shards: one owner per key by rendezvous hash | `ownerOf` in [`service/records.ts`](../../app/src/lib/game/service/records.ts) |
| Caches: SELECT, SET and DELETE by key, expiry, eviction; Query outcomes | [`stations/cache.ts`](../../app/src/lib/game/stations/cache.ts), [`stations/app.ts`](../../app/src/lib/game/stations/app.ts) |
| Edge cache | [`stations/edge.ts`](../../app/src/lib/game/stations/edge.ts) |
| Job queues: capacity, redelivery, dead letters, lanes | [`resources/broker.ts`](../../app/src/lib/game/resources/broker.ts), [`service/media-jobs.ts`](../../app/src/lib/game/service/media-jobs.ts), [`stations/broker.ts`](../../app/src/lib/game/stations/broker.ts) |
| Workers and slots | [`resources/workers.ts`](../../app/src/lib/game/resources/workers.ts), [`stations/encoder.ts`](../../app/src/lib/game/stations/encoder.ts) |
| Event log with batched counting | [`service/view-counts.ts`](../../app/src/lib/game/service/view-counts.ts), [`stations/stream.ts`](../../app/src/lib/game/stations/stream.ts) |
| Cables: bandwidth, send buffers, loss | [`service/request-links.ts`](../../app/src/lib/game/service/request-links.ts), [`service/web-transport.ts`](../../app/src/lib/game/service/web-transport.ts), [`engine/link-loss.ts`](../../app/src/lib/game/engine/link-loss.ts) |
| Outages of a building or a zone | [`engine/faults.ts`](../../app/src/lib/game/engine/faults.ts) |
| DNS over several public fibers | [`service/public-ingress.ts`](../../app/src/lib/game/service/public-ingress.ts) |

### Server platform modules

A server platform is an app server that runs its modules. A platform may have several Ethernet modules: a request enters at the one its cable plugs into (`Machine.program.intakes`, from the cables' `ports`) and walks the module grid by one routing rule, `walkModules`. A Router is a strip of 1 to N cells (`moduleProgram` lays one segment a cell); each cell has an outlet on its left and one on its right, and the last has one straight on, so N cells give 2N+1 outlets. They are numbered as the player reads them: the left of each cell, then straight on, then the right of each cell (`attachedOutlets` in [`resources/module-grid.ts`](../../app/src/lib/game/resources/module-grid.ts)). Its first segment picks the outlet by its route rules (`outletPick` in [`stations/modules.ts`](../../app/src/lib/game/stations/modules.ts)) and the tray rides the strip to it. At a Query the server sends the Query's statement to the machine that Query is cabled to (a Query with no cable stops the tray), and when the answer is back the request walks on from the Query's found or miss exit to the Reply. A Splitter forks a request into two trays that run side by side and a Merge joins them.

**A platform is a factory.** Its modules are machines on a floor ([`resources/deck.ts`](../../app/src/lib/game/resources/deck.ts), [`stations/trays.ts`](../../app/src/lib/game/stations/trays.ts)):

- **Each module has its own times**, in the catalog's `modules` at CPU speed 1: `moveMs` to travel onto it from the module before (4 for every module a belt feeds, so a belt tile takes 4 ms, the same as a cable hop) and `workMs` for what it does there (Ethernet, Reply, Router, Pack, Splitter and Merge 4; Query 6; a belt 0). A Query's answer rises on its return lift in `returnLiftMs`. A longer path takes longer.
- **A module holds one tray.** A tray asks for the next module when its work is done. If that module is taken it waits on the one it stands on, in a line kept in the order the trays asked, so a slow module backs trays up behind it, a module each, as far as the Ethernet. A lift that raised a tray stays taken until the tray has rolled clear of it.
- **CPU speed is the platform's tier.** It divides every travel and work time on the platform, so a tier-2 platform carries twice the trays. It never changes a cable's latency: a link between buildings takes its fixed time whatever its length.
- **Throughput is the platform's stack.** A platform with `storeys` above 1 runs that many decks of the same modules, each holding its own trays (`PlatformDeck.storeys`). A request arriving at the platform goes to the deck with the fewest trays on it or in line, in turn among equals, and every tray made of it (a returned answer, a row, a Splitter's second tray) stays on that deck; the tray's record names the deck in `storey`. No time changes: two decks carry twice the trays at the same latency. The load reading is the mean of the decks'. A deck put on takes requests at once. A deck taken off drops the trays on it at that moment, running or paused: each stops where it stood and its request fails (the station's `edited` hook, which `Factory.rewire` calls on every live edit; a layout changed under its trays drops them the same way). A request whose Query is still out fails when its answer comes back.
- **The Query is the slowest module**, 10 ms a tray, so a platform passes about 100 requests a second a tier through one Query. Its Send is free again once the tray sinks. A statement can wait below the deck for a pooled connection while later trays use the module.
- **An Ethernet keeps a buffer** of requests that have arrived. One that has not started 2 s after it was sent is turned away with "queue is full".
- **A Merge seats one request at a time**: it is kept for the second tray of the request whose first it holds.
- **Load** is the share of the last 100 to 200 ms that the busiest module stood occupied (`load` in `deck.ts`). The inspector and the autoscaler read it.
- **Power loss** drops every tray on the deck and in its buffers, each failing with the platform's reason.

The record of a walk (`Step` in [`resources/module-grid.ts`](../../app/src/lib/game/resources/module-grid.ts)) holds, for each module, when the tray asked for it (`arrive`), was admitted and left the module before (`start`), reached its centre (`moved`), finished its work (`worked`) and left (`end`), and for a Query when its statement left the platform (`depart` after any connection wait), when the answer took the lift (`call.liftAt`) and was back on the deck (`call.resume`).

The walk is plain data on the request (`ModuleWalk`), so a save in the middle of a walk resumes it. Each walk is recorded in `Traffic.walks`, and the deck painter draws each tray and each moving part from those times alone. When the player changes the layout under a tray (moving, fitting or lifting a module), the platform's `program.revision` changes and that tray stops with a reason instead of riding a path that is gone.

### PostgreSQL queues

A platform opens connections on demand. It reuses idle ones before opening more. When the pool is full, calls to that database wait in order at their Query. A free connection lets the next call leave on the cable. The connection remains busy through the reply crossing and is released on receipt or failure. Lowering the limit closes surplus idle connections immediately and retires any remaining excess as calls finish. Adding decks and raising CPU speed leave the limit alone.

The [PostgreSQL station](../../app/src/lib/game/stations/postgres.ts) runs three stages. All queues use the request's existing two-second patience budget.

1. A free CPU core takes the next query. Each performance level adds two cores. Scans, index upkeep and connection contention affect processing time.
2. A write holds its row lock through commit. A write that boards during CPU work reserves its row before taking the elevator. Other writers acquire the lock in readiness order. Other rows can proceed. A blocked writer keeps its connection and frees its core. Reads see committed data at pickup.
3. The single disk elevator takes ready disk work in order. If it is free, it can also take a query doing CPU or transaction work. The package starts moving as soon as it boards and waits inside the spindle. A keyed read takes 1/60 of a simulated second of disk work at performance 1. Work scales with the query and higher performance speeds the disk. Writes commit when the elevator docks. The reply leaves at docking.

`TrafficStay.query` identifies a client wait by cell and deck. `TrafficStay.sql` records CPU and row-lock timing. The lift stroke runs from `start` to `end`, with the transit duration recorded separately from the hold at the spindle. The floor and the inspectors use these events and the same station state. Save format 3 retains active visits, cable crossings, borrowers, queues, lock owners and the remaining disk trip.

### Not yet on the floor

These mechanisms are kept because they express operations the live service does not run yet. Each still runs only under its own loop, so none is reachable from a level. Port one by giving a station or request class its operation, then delete the file.

| Operation | Files |
| --- | --- |
| Customer timeouts, retries and polling | `resources/client.ts` |
| Upload body buffering and polling for a result | `upload-service.ts`, `upload-readings.ts`, `resources/state-rows.ts` |
| Streamed replies and batching | `campaign/ai-workload.ts`, `resources/module-line.ts` |
| Online migration between shards | `resources/migration.ts`, `resources/ownership.ts`, `campaign/migration-profile.ts` |
| One query per row against one batched query | `resources/row-binding.ts` |
| Stored joins | `resources/recipe-store.ts` |
| Pods, readiness, rolling deploys, clusters, links between regions | `infrastructure/`, `resources/copies.ts`, `resources/service-line.ts`, `service/cluster.ts`, `service/scaling.ts` |

## Drawing

[`paint.ts`](../../app/src/lib/floor/paint.ts) draws a frame from three things: the placeables `Floor`, the service's board and the `Traffic` record at the pace loop's `now`. It never advances or changes them.

| Part | Files |
| --- | --- |
| Projection and depth | [`camera/workshop-camera.ts`](../../app/src/lib/floor/camera/workshop-camera.ts): world points to the 2D orthographic floor and back |
| Buildings | [`buildings/machine-sprites.ts`](../../app/src/lib/floor/buildings/machine-sprites.ts) registers one animated sheet per art family and tier. The server platform, PostgreSQL and the dock have their own painters. |
| Module deck | [`deck/open-deck.ts`](../../app/src/lib/floor/deck/open-deck.ts), [`deck/grid-floor.ts`](../../app/src/lib/floor/deck/grid-floor.ts), [`deck/grid-motion.ts`](../../app/src/lib/floor/deck/grid-motion.ts): the deck, its modules and the trays moving along each recorded walk |
| Cables | [`cable/cable.ts`](../../app/src/lib/floor/cable/cable.ts): the fiber sprite, its jacks and the glow of each crossing |
| Losses | One effect for a packet lost on a deck, at a building or on a fiber, aged from the recorded loss ([`effects/packet-burst.ts`](../../app/src/lib/floor/effects/packet-burst.ts)) |
| Poses | [`animation/clip.ts`](../../app/src/lib/floor/animation/clip.ts): the one place a pose index is computed, from a recorded stroke or from stage time |

A machine sheet stands with its base's ground center on the building's deck point (`sheetFoot`), and the catalog footprint is that base, so cables plug into what the player sees.

### Animation

Four rules hold for everything drawn in the world:

1. **One clock.** Every position and pose comes from the playhead: simulated time for trays, hardware and cable light, and `stageMs` for mechanisms that only cycle (a building's loop, the crane, the sky). Pause freezes all of it. Only window chrome reads real time.
2. **The engine states the timing.** On a platform a module's travel and work, divided by CPU speed; between buildings a link's fixed latency. The record says when each begins and ends.
3. **The painter only interpolates.** A position or a pose is a function of the record and the playhead. No painter keeps a timer, accumulates anything or guesses a duration.
4. **A pose for every frame.** The floor draws 30 pictures a second of stage time. At 1× a moving sprite shows a new picture on every frame in which it crosses an art pixel, so each strip is baked with a pose for each frame its motion lasts. A building's loop starts with the first packet it serves and finishes the stroke it is in.

The render test samples a recorded run on every frame and checks the belt speed, that no tray jumps, that no two trays share a module or a part, that 4× shows the same positions at the same simulated times, and that every platform strip has the poses its catalog time needs.

## Saving and replay

`LiveFloor.checkpoint()` holds the floor, the journal of commands and the world's checkpoint: the clock, ids, random state, the event queue and every resource's state. Restoring it and playing on gives the same result as never having stopped, and `LiveFloor.replay` rebuilds an attempt from its journal alone. State a station needs between events must therefore be plain data reachable from `Factory.checkpoint()`.

A checkpoint carries `saveFormat`. The campaign page stores each level's checkpoint in the browser and resumes from it, so raise `saveFormat` whenever the shape of saved state changes. `restore` refuses a checkpoint of another format, and the page then starts that level over.

Campaign saves ([`save.ts`](../../app/src/lib/ui/floor/save.ts)) keep the completed level keys and each level's running attempt.

## Verification

Run `npm test`, `npm run check` and `npm run build` from `app/`.

- The [simulation tests](../../app/src/lib/game/__tests__/simulation-engine.test.ts) cover clock order, replay, each mechanism on a small synthetic floor, and a save and restore in the middle of each.
- The [rendering tests](../../app/src/lib/floor/__tests__/render-engine.test.ts) cover projection, anchors, depth and the seams between cable and deck.

Add a case only for a distinct engine behavior. Tune a level with a scratch test that opens `LiveFloor.open(setupOf(level, seed))`, runs reference commands and checks `world.won`; then play it.
