# Curriculum and progression

See the [system design coverage audit](system-design-coverage.md) for gaps and proposed additions.

**The playable progression is the live campaign** ([course](../../app/src/lib/campaign/live/course.ts), [chapters](simulation-engine.md#scenario-inventory)): The Order Desk (New Grad: serve, survive a restart, ride a rush, pay the bills), The Parts Store (Junior: survivor capacity, caching a hot product, replicas for a wide catalog, scaling on a budget), The Video School (Senior: the video-site interview from first design to a zone drill) and The Launch Season (Staff: autoscaling, warm headroom, scale out and up). Every level runs live and is won by holding its promises for an unbroken stretch. The rest of this page describes the earlier roof-program campaign; treat it as source material for future live levels.

The earlier progression used the [rocket Campaign map](campaign-architecture.md) and [course registry](../../app/src/lib/pallet/works/course.ts). Each scenario owns one installation across four to six goals. Check the previous build against every new requirement. Keep the customer’s order visible from the initial request to the final consequence.

The first Campaign opens [Rae’s Node.js roof](node-platforms.md#programming-the-roof). Follow a save and two pickups before introducing the second counter. Keep the installed program for the shared-storage, disk-capacity and connection-limit follow-ups. The Tutorial still teaches guided construction independently.

In [The blueprint depot](node-platforms.md#one-package-per-row), use one table for five shifts. A short list can be wrong, a correct list can arrive late, and an index can hold up the next save. Let players see which happened by following a returned row.

The first 36 goals teach the belt program. In the later installations put the decision at the equipment that owns it. Slide a hash boundary between disks. Fit Pod stamps against host slots. Patch a route to a queue, watch the worker take the ticket, and compare a signed reply across both legs of a WAN cable. A camera change should keep the same instant on the clock. The [conversion record](roof-conversion.md) links the playtests.

The earlier desk inventory below uses [chapters.ts](../../app/src/lib/campaign/chapters.ts) plus Your first web server. Treat its boards as source material. A hidden scenario cannot be a prerequisite.

## How much freedom to give

Think of a Campaign as a chess puzzle. A Tutorial can guide the decisive move. In a Campaign the player reads a prepared position, considers plausible alternatives and tests a plan. Count choices that affect one another across the scenario. Aim for two or three in New Grad and three to five in Junior. Use these as review prompts, never as click quotas or hard limits.

For example, two FFmpeg slots on one machine and two machines with a slot each can both meet the opening deadline. The second design may need two private output routes when the films must reach storage. In Last seat the safety requirement has a single correct interpretation. Let the player discover why a seat number alone cannot authorize checkout by tracing the losing attempt.

Review the shortest credible solution, a competing design and a near miss. Remove irrelevant options, keep useful alternatives visible throughout and make each failure explain a different cost. See the Campaign balance section of the playtest report.

## How guidance changes

Teach each technology at its first meaningful decision. Reuse it whenever it makes a later problem more interesting. Supply routine infrastructure and wiring on the starter board unless rebuilding it is an explicit test. Give a brief reminder or optional review when the player needs a familiar concept. Direct entry should supply the same context as sequential play.

A Tutorial guides the new decisions through short story pages, matched measurements and prompts beside the controls. A Campaign offers an optional experiment and leaves the final design to the player. Both formats begin with a customer, a reason to care, a request path and measurable requirements. Compare the costs of alternatives before recommending one. Explain the outcome using the measured board and accept valid alternatives.

Guide wiring on the floor. Use a `connect` or `disconnect` cue with the actual source and destination for the current board. Resolve repeated machines by their role and remaining work. Explain why the cable belongs there, then let the blinking line or × guide the action. Keep the inspector for diagnostics and settings. For a building, give the `build` cue a `near` tool or a specific `spot` in board coordinates. Leave space to see the next cable. Accept any legal placement and test the hint with its preferred tile occupied.

Each goal should make sense on its own. Introduce the customer and what changed, explain the problem before naming a new tool, then state the target and first experiment. On success, connect the measured outcome to the decision that produced it. In Order fulfillment the shop reserves Lina’s bag, the clerk needs her new address, and the shop then asks the dispatcher to check payment too.

Closing a completed scenario’s result opens **What you learned**. Add a short [recap](../../app/src/lib/campaign/recaps.ts) for each scenario. Cover the whole scenario in terms that hold for different passing designs and goal orders. Keep numbers from the player’s attempt in the goal debrief. Name the work saved and the cost someone else paid. Give a concrete situation where that trade could reverse, such as logging every click but rarely reading the log. Practice and failed runs return to the experiment.

## New Grad

The [New Grad kit study](new-grad-kits.md) tests the same 19 chapters on a separate practice floor. See the [36 comparisons](new-grad-kit-results.md) for where each decision holds under new demand. Campaign progression stays independent.

Fourteen Tutorials introduce the foundations. Five Campaigns ask players to combine them. Each row lists the new decision and the knowledge it builds on.

| Scenario | New decision | Prior knowledge or supplied setup |
| --- | --- | --- |
| Your first web server | Wire a request path and verify latency and read-your-writes | Modem and floor controls |
| Catalog launch | Compare database capacity with limiting concurrent work through PgBouncer | Working web app and database |
| Guestbook | Trade shared access for a single-host embedded store | Working remote database and readback |
| [Moonrise Publishing · Part 1 — The publishing platform](sql-vs-nosql.md) | Balance index upkeep, joins and copying a byline | PostgreSQL holds the newsroom data |
| Orbit Books · Part 1 — The expanding catalog | Separate product shape from shared supplier identity | Compare PostgreSQL tables, JSONB and MongoDB documents |
| Moonrise Replication · Part 1 — The morning edition | Offload public reads, then protect the editor’s read-your-writes guarantee | A working PostgreSQL path. Place one read replica and wire both replication and queries |
| Festival poster | Speed up repeat scans, correct a printed link with a purge, then preserve bookmarked artwork with immutable URLs | Node.js holds the original files. Cloudflare caching carries forward after opening day |
| Tiny Orbit Search · Part 1 — Short links | Introduce DynamoDB with a ticket scan, then compare confirmation speed with dashboard visibility | Choose PostgreSQL or DynamoDB on Node.js. Both lookups and all 800 links are supplied |
| Tiny Orbit Search · Part 2 — The unexpected query | Find films by language and genre with two existing indexes, then prepare a frequent lookup | Compare filtering after a query, intersecting IDs and maintaining a third index |
| Tiny Orbit Scaling · Part 1 — Sharding | Spread festival writes across servers | Keep PostgreSQL and its indexes. Build and wire three more servers. Compare per-server queues, rows and cost |
| Comet Parcel · Part 1 — Dispatch desk | Trace a task from producer to broker to worker and share capacity between deadlines | RabbitMQ and two Celery workers are wired |
| Comet Parcel · Part 2 — Order fulfillment | Chain shipments to successful reservations, group independent address and print requests, then recover payment and stock confirmations | Each goal supplies the task route and two workers. Choose workflow and group on Node.js. Install PostgreSQL for the restart |
| Moonrise Feed · Part 1 — The reading list | Decide whether to prepare lists on publish or combine stories on demand | Queue, worker, source rows and connections already installed |
| Public market | Protect all entrances and check ownership at commit | Existing gateway with a bypass |
| The viral blog | Choose a cache lifetime and eviction policy | Apply freshness to Redis. The second goal reuses the cache |
| Moonrise Publishing · Part 2 — The byline correction | Meet a freshness promise after changing 73 bylines | Revisit the publishing design under quieter traffic |
| The night shift | Route by endpoint, restrict report permissions and limit admission | Apply public access rules to several clients |
| Premiere Night | Balance encoding slots and deadlines, then publish a file by key to shared object storage | Apply queue scheduling to jobs of unequal length |
| Last seat | Check reservation identity and expiry atomically | Apply commit-time checks to concurrent buyers |

## Junior

[Junior rocket kit study](junior-kits.md) maps the 25 visible chapters to the experimental practice boards with measured alternatives for all 52 goals.

Junior and Senior Campaigns start with the traffic source and any infrastructure that is part of the problem. Existing records belong to the workload. Growing pains keeps the running cluster because the player must move live data. A guided example runs on a separate board and cannot earn credit. A passing design carries into the next goal. Judge the service by its customer promises, with no minimum machine count.

| Scenario | New decision | What the player should remember |
| --- | --- | --- |
| Nova Seat Map · Part 1 — App outages | Provide redundancy and size surviving capacity | Scaling one app cannot keep it online during a restart |
| Moonrise Replication · Part 2 — Breaking news | Confirm remote application, decline edits during a known break and recover the writer | The morning edition’s replica and both cables are in place |
| Size the request path | Locate drops across bandwidth, buffers, threads and queue depth | Follow a request and compare deadlines and lease |
| Shared render farm | Reserve workers and lend idle slots | Non-preemptive jobs can occupy a worker at the wrong time |
| Upload intake | Choose HTTP acknowledgement timing, polling and interrupted upload handling | Apply durable progress to status reads and manage polling cost |
| Lost acknowledgement | Make retries idempotent, then pace attempts through temporary failure | A recorded result survives a restart. Decide whether repeating its effect is safe |
| Index updates | Resume a missed feed and suppress repeated versions | Replaying work can repeat an effect |
| Auction Night | Serialize by lot under a storage budget and enforce the closing boundary | Commit checks from Last seat and grouping from Order fulfillment |
| Midnight Drop | Shift capacity as locality changes and keep cached prices current | Redis and PgBouncer are wired on arrival |
| Activity history | Choose a Cassandra partition key, clustering order and time bucket | Follow a user query across a month boundary |
| People you may know | Compare SQL adjacency lookups and Neo4j traversal | Follow two paths and bound expansion at a popular user |
| Tiny Orbit Scaling · Part 2 — The hash ring | Compare modulo, consistent hashing and virtual nodes. Move four servers to five | Two Measure experiments lead into a guided Ready run with concurrent edits |
| Tiny Orbit Scaling · Part 3 — Growing pains | Expand a live three-server cluster before the premiere | Choose routing before Ready. Place, wire, copy, catch up, verify and switch under load |
| Tiny Orbit Scaling · Part 4 — The viral link | Distinguish a busy creator partition from a single viral code | Size the shard set, split the creator index and decide what to cache |
| Orbit Books · Part 2 — The marketplace | Assign product, history, checkout and graph queries under a shared lease | Apply the database Tutorials independently |
| Moonrise Feed · Part 2 — The celebrity problem | Combine independent delivery filters and read sources. Test shared author caching | Build the write and read paths. Compare direct lookups with prepared lists |
| On call | Distinguish app saturation from database saturation under similar symptoms | A tuned pool is provided for both incidents |
| The shared machine | Resize a Pod for one trailer, then split the same ten units across preview encoders | FFmpeg and a connected host are supplied. A Pod must fit on one machine |
| Nova Seat Map · Part 2 — Keep three running | Restore Service capacity through a lost machine, then a zone outage | Two hosts can share one failure domain |
| Where did the data go? | Recover a seat after Pod replacement, then move the writer within the disk’s zone | PostgreSQL starts with temporary storage. Check the actual row after each interruption |
| Nova Capacity · Part 1 — Opening night | Order cloud machines ahead of a sale, then scale replicas for an unexpected rush | A pending replica still needs a compatible host and startup time |

Worker recovery and the introductory bid race remain internal fixtures. Old links lead to the corresponding live goals. Launch day and Chat catch-up remain hidden.

## Later difficulties

Senior integrates estimates, traffic shifts, failures and cost on one growing board. [Make a video site](senior-capstones.md) is the current six-goal example. Stay online remains hidden. Aim for independent end-to-end designs from requirements and a near-empty board at Staff.

[The spare nozzle](scripts/nozzle-reservations.md) combines a local stock transaction, durable worker handoff, and idempotent refunds at a separate settlement service. Its four shifts follow the same paid reservations through a write abort, a restart, and seeded loss in both directions.

Follow [Scaling and uptime](scaling.md) from a single late request to a regional bottleneck and a 64-host launch. Keep early equipment small enough to follow one order. Make later promises depend on what happens across a sustained wave, including recovery.

### Regional infrastructure campaigns

[Regional clusters](regional-clusters.md) follow the earlier wired scenarios within each tier. Each goal supplies an editable design. The same customer demand plays again after every change.

| Difficulty | Scenario | Decision and evidence |
| --- | --- | --- |
| Senior | The overnight render farm | Fit batch work to GPU hosts, then schedule recurring exports and collect logs. Check completed files and logged replies |
| Senior | Release day | Leave capacity for a rolling update and expose a canary to a small share of visitors. Check replies by version |
| Senior | The second region | Build two independent entrances, survive a regional loss, then link private services. Inspect regional replies and paid crossings |
| Staff | The hybrid migration | Extend an owned archive with cloud workers during a shortage and a spot interruption. Compare replies, export completions and total bill |

[Calendar scenarios](../../app/src/lib/campaign/seasons.ts) have a separate progression from Junior through Staff where players choose capacity policies over time. In the four Junior and Senior Campaigns, players also build a service path. Measure scores the same hourly run for availability, timely publication, longest shortage and total spend in each forecast. The two Senior services also experience recurring encoder pauses.

### Calendar scenarios

| Difficulty | Scenario | Horizon | Decision and evidence |
| --- | --- | --- | --- |
| Junior | Nova Capacity · Part 2 — Room to grow | 7 days | Schedule nodes before seat sales. Compare peak Pending Pods with lost demand. |
| Junior | The second rush | 14 days | Keep or release machines between promotions. Compare repeat starts with idle spend. |
| Junior | Buy or rent? | 30 then 90 days | Compare short rentals, hardware delivery and commitments on sustained work. |
| Junior | The hosting bill | 90 days | Cover the baseline or commit for peak demand. Inspect unused coverage. |
| Senior | Build a live sports platform | 30 days | Serve the scheduled match and overtime using one policy. |
| Senior | Build a rendering platform | 90 days | Size a fleet for a temporary order and a hardware outage. |
| Staff | The capacity plan | 180 days per goal | Meet a service target, cut cost, then survive slow and rapid growth. |
| Staff | The cloud migration | 365 days | Balance hardware lead time, transfer costs and contract renewals. |

## Authoring checks

Use [the same rules for every puzzle](../../AGENTS.md#every-puzzle-uses-the-same-rules). Name the existing operations each follow-up combines and the pressure that changes. Increase difficulty through interacting constraints. If a missing rule is essential, implement it in the shared engine and demonstrate its use under unrelated demand.

Read each goal in play order, including the first failed result, its coaching, the next prompt and the closing recap. Give each explanation one home. A worked example should apply the concept, the board cue should point to the next action, and the recap should draw out a consequence. Keep essential targets and direct-entry context. Move optional background to Review lesson when it would otherwise repeat an earlier step.

Keep the difficulty consistent across the menu, routes, installed mission and available equipment. Give each wired scenario one Build menu and one set of inspector controls for all its goals. A setting may depend on the selected machine, its connections or another setting. Keep earlier choices visible and editable when the workload changes. Carry the installation forward and declare each goal’s promises. A cold start can use a prepared position. Test the actual editor, a passing alternative, a failed attempt and a restart. Compare outcomes under matched seeds and record them in playtest notes. See [the playtest checklist](campaign.md#reviewing-tutorials-and-workshops).

## Staff AI interviews

Choose any Campaign independently. Public fiber and Node.js are wired for the first goal. Each goal carries the design forward. A direct visit with no saved board supplies the previous reference design. The optional experiment varies one setting on a prepared board. Players discover the rest by inspecting individual requests and comparing outcomes. The platform has four goals with 12 to 15 runs over 18 simulated seconds. The knowledge assistant and inference platform use twelve cases in twelve seconds. The returns desk carries four proposals through six seconds per goal. All model behavior and rates are fictional.

| Campaign | Opening decision | Follow-up | Evidence |
| --- | --- | --- | --- |
| Build an AI agent platform | Route support and review work within a shared token and lease budget | Expose a status API, protect support during a surge and resume after two worker failures | POST latency, GET volume, completion visibility, retries, lost runs and repeated checks |
| Enterprise knowledge assistant | Combine indexed retrieval with cached answers | Recheck access and policy versions | Token use, stale citations, latency and exposure |
| LLM inference platform | Balance batch delay and worker capacity | Absorb longer summaries with one slot unavailable | Chat first token, completed summaries, utilization and lease |
| [The returns desk](scripts/returns-desk.md) | Protect edited proposals during human review and keep workers available | Recover a lost payment reply, retrieve a current policy and coordinate two specialist agents | Receipts, unauthorized and duplicate payments, citation versions, retrieval tokens and specialist timings |

After Continue, practice aloud before opening the reference design. On a miss, use Explain result to open the optional review. The self-review covers API contracts, sizing, evaluation and alternatives. The measured score only covers simulated outcomes. See the [scenario scripts](scripts/) for sources.

## Puzzle design review

See the [review of all 44 playable New Grad and Junior scenarios](puzzle-review.md). Numbered parts continue one story in desk order across difficulties. The part number does not lock progression or transfer a board between scenarios.
