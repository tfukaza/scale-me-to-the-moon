# What fits on a Node.js platform?

[Try the 100-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [See all the hosts](playtests/node-platform/03-all-hosts.png) · [Follow one packet](playtests/node-platform/06-cache-miss.png) · [Review the desktop screenshots](playtests/node-platform/README.md)

## Application logic review

See the [application module coverage review](application-module-review.md) for workflow coverage and the shared operations that still need a fitting.

**Use one modular platform.** A small shop and a large installation use the same sockets. 4×4 is the default for new hosts. A wider roof gives the player space for more application logic, while CPU slots and replicas determine how much work can run at once. In the large lab each endpoint owns a program on its host. Switching endpoints shows a different installed handler on that same machine. Editing one leaves the others in place. Bulk copy fits the endpoint to matching peers with its named routes installed. Carry a single handler to stage a fitting before wiring it. [Play the spare-reader rollout](campaign-playtest-report.md#everything-app--which-roofs-can-reach-the-spare)

**Open collection** takes a ticket for posts alone or posts with a headline. Pass both through the same Intake and use a Filter to decide which Calls the ticket requires. **Open article** uses one fitted route to Redis, a primary or a replica. Old grids that used separate names can be refitted from the Program inspector. [Endpoint catalog](everything-app-contracts.md) · [Play the mixed collection](scripts/everything-app.md#share-one-handler-across-collection-requests)

A player should be able to follow one pilot's ticket through each decision. A wrong answer from a fast server must still disappoint the pilot. Use these checks when deciding whether the palette is sufficient.

| Decision | What the player can express today | Limit |
| --- | --- | --- |
| What entered the server? | Intake admits a ticket. Filters separate a loaded save from an address-only read, match a stamp or test the returned value. Both exits can feed one belt. | Available predicates depend on the application contract. The lab tests page length or a minimum revision learned from an earlier delivery. Full pages and pages that meet the minimum can still be stale. |
| Where should a read go? | A three-socket Call binds storage, a cache, a replica or another compatible service. A Query Builder binds a table column to a field on the original ticket or the latest returned row. Split the returns to pay for a second lookup only on a miss. | Field binding currently applies to a pair of declared tables. Several service endpoints expose one compatible destination. |
| How much work reaches the app? | Campaign SQL can match two ticket fields and limit the newest results. Every row consumes a return slot. In Everything app, a Filter can skip an unrequested dependency. Pack projects related rows and the Assembler validates fitted slots on an incoming pallet. | Each table Call has its own row train. The roof assembles one finished train for a multi-item reply. |
| Can the caller act on the answer? | A broker receipt confirms queue admission. The later worker determines completion. A rejected save can answer without changing the row. An unwired return can lose a committed receipt. | Durable retry and idempotency depend on the application and store. The editable two-lane split currently supports read-only operations. |
| What has to be saved before acknowledging a write? | A SQL Call can use the default, reply after the primary commits or wait for a ready replica to apply and confirm the write. The [Receipts study](scripts/everything-app.md#choose-when-a-write-can-reply) shows the three timestamps in the same customer's trace. | The city models one confirming follower. Writer promotion and leases are separate decisions in Two launch sites. |
| Who may receive the data? | Knowledge uses the ordering of its permission check and cache lookup. A hit can bypass a misplaced check. | Knowledge, Celebrity and Night have constrained wiring. Their service schedules remain fixed. The lab has no general authorization module. |
| What gets copied? | Each admitted lab request retains its program and serving Pod across a Call. Local CPU availability belongs to that Pod. Media copies belong to a host. Redis and database records belong to their respective external machines. | Sky prints has an editable service master and constrained lookup slots. Its copies cannot yet run every application recipe. |

The [shared circuit library](../../app/src/lib/game/resources/node-program.ts) supplies the starting positions. [Module rules](../../app/src/lib/game/resources/module-grid.ts) own legal contacts, travel direction, local instruction costs, branch decisions and return wells. [Lab instructions](../../app/src/lib/factory/city/application-roof.ts) resume on the city's event queue. Campaign adapters use the same contacts with their own service bindings. A fixed processor shows an occupied lane for its measured span. It offers no invented query or editable belt.

### Turn the view

In Everything app, **Rotate view 90° clockwise** sits beside the zoom controls. The selected roof stays in view. Belts, ports and cable runs turn with the floor while editing and replay keep their place. Four turns return to the original orientation.

### Compare traffic levels

Everything app's standard floor opens at **Traffic 4×**. Studies such as Batch and Parallel apply the increase to their own scheduled requests, so the relevant fittings get more work while the rest of the floor stays busy. Audience study opens with its authored round. The traffic control starts a fresh measurement on the same installation at either load. Playback speed is independent of demand.

**1×** slows the whole view during roof work so you can follow each handoff, including on neighboring roofs. It advances quickly across gaps in roof activity. **Real time** plays the full shift at the simulated clock's normal rate.

Automatically scheduled visitors arrive with small timing variations at both traffic levels. Each wave keeps its count and visitor order within the second. A fresh run repeats the same arrivals, and a request sent by hand keeps the time it was sent.

The Intake's three amber shutters show waiting tickets. A shutter closes as a ticket starts its booked work. The roller seat holds the next ticket while the rest of the buffer stays below the roof. Three lit shutters mean three or more waiting.

### Build a query and choose its return belts

Fit a one-tile Query Builder on the belt before a Send when the request needs a prepared key, match, or batch. The builder stamps the ticket on the roof. Send chooses the service and any deadline. The two return wells post the measured outcome to their own belts. Select either well to change its routing or share a lift.

### Resizing the roof

Open a programmable roof in [Everything app](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) or [the Campaign museum](http://localhost:5173/campaign?chapter=museum-tickets&goal=1). Drag either ribbed grip on the front rim, or focus it and use the arrow keys. The default is 4×4. Each side starts at a minimum of three whole tiles and can grow as far as the deck and nearby buildings allow. A 3×3 platform can fit a direct lookup or a cache with a shared Postgres return lift. A deeper roof leaves room for another route or Call. [Drag at the museum](playtests/node-platform/campaign/dragging.webp) · [Compact lookup in Everything app](playtests/node-platform/resize/compact-work.png)

- The two back edges stay in place. Each fitted module keeps its orientation and position. A blocked drag identifies the fitting that would be cut off or lose its outer edge. Refit the machine or leave the roof at its current size. Nearby equipment and the platform boundary also limit the drag. [Blocked Call](playtests/node-platform/campaign/blocked.webp)
- Everything app applies the footprint to all endpoints on the host. Campaign installations that share one circuit use the same footprint on all its hosts. Cables follow their fitted hosts and keep the same connections and latency. Undo, reload and the next Campaign goal preserve the installation.
- Old layouts keep their fittings and settings during refits. The roof can grow to make room for separate modules when the site has clearance. If the layout needs more room or a different route, the saved handler stays available for repair.
- CPU slots, workers and replicas have separate capacity controls. Extra sockets use floor space and let the player fit more work. Every additional belt or filter still takes CPU time.

The editable Campaign roofs and Everything app use the same fitting rules and modules at every supported size. Tutorials, fixed processors and physical Pod templates still use their authored footprints.

### Stack a Node.js host

In [Everything app](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=batch), select an on-prem Node.js host and use **Stacked floors** to add up to three processor lanes. Each lane runs the same fitted program with its own CPU reservations. Edit the circuit on the top deck. The network lead and the power switch belong to the whole host.

Three ready floors admit up to 36 requests per second and cost $24 per hour in the lab. A new floor added during a shift needs time to boot. A floor being removed finishes admitted work. Adding a floor leaves the roof width, depth and external connections in place. The compact supports space modular floors 29 art pixels apart. Lower decks show the upper deck’s shadow and replay work from their own lane. [Three floors during a shift](playtests/node-platform/vertical-stack/three-floors.webp)

### Fit different roofs to different jobs

The [Roof study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=1) uses 3×3 media roofs, a 4×4 briefing and a 4×6 briefing with a fallback. A media endpoint makes one Call. A briefing needs the feed and headline Calls plus Pack, and each Call returns its own data. The replica result can pass through the same **At least last seen?** Filter used for feed pages. Here it tests the headline edition the reader last saw. The No belt and the replica refusal can both route to a new query at the headline primary. Adding backup capacity with a second live replica cable is an alternative to the larger program. [Measured outcomes](campaign-playtest-report.md#everything-app--build-the-launch-briefing)

### Split two reads and wait at Pack

In [Parallel study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=parallel), select app-4 and its Splitter at socket 6. The two outlets carry copies of the same ticket. The copies can take different routes, share a belt and run separate Calls. Merge at socket 14 waits for both lanes and releases them to Pack at socket 13. On a briefing, Pack assembles the page and headline. On a hot article, it keeps the newer of two editions of the same headline. The original reply cable still has to deliver the result. [Timing and fault playtest](campaign-playtest-report.md#everything-app--the-two-halves-of-the-briefing)

### Follow a key from an earlier Call

In [Key study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=keys), Plans and Engines each occupy a cabled PostgreSQL building. Plans matches its `id` to the ticket’s `id`. The next Call on app-2 starts with that same ticket key. Open the Query Builder at socket 7, choose **Returned row**, and set `engine_id` as the key field. The connected Send at socket 8 selects the table. Engines compares this value with its own `id`. The returned row reaches the same Pod before the next SQL booking can start. A missing key takes the local Miss lift. An explicit refusal can also take Miss when fitted. A lost reply still has to be accounted for on the cable.

A Filter fitted with **Related fields requested?** can bypass the second Call for a cone-only ticket. Pack sends the requested fields and preserves absent optional parts. A plan without an optional engine can return an empty engine slot. A plan with an engine reference needs a result for that slot. Matches that produce several rows take Miss for a single-row Call. The receipt shows the source field, matched value and rows examined, along with the outcome and actual returned parts. [Desktop playtest](campaign-playtest-report.md#everything-app--follow-the-engine-reference)

### Combine repeated keys within a page

On the [Batch study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=batch), a Plans Call retrieves the latest saved rows for the owner named on the ticket. Try the Query Builder at socket 7 on app-2. With batching off, Engines handles one query for every present reference. **Batch keys** collects distinct references from the received page and uses one SQL query. The Builder spends the extra time collecting the keys before Send. A request for one plan sends the same number of SQL queries and returned rows either way.

Each returned database row travels as a separate package on the installed cable. Pack waits for the complete train and restores the Plans order, including repeated engines and empty optional slots. On app-4, follow the 4×5 roof's **More than one row?** Filter to the separate single-row and batch Calls. The receipt shows which route ran, what was sent and which engine rows returned. [Desktop playtest](campaign-playtest-report.md#everything-app--pack-raes-latest-plans)

The finished multi-item reply has its own chain on the return belt. Its cars follow the actual public path and the request completes after the last one arrives. The [Audience Assembler](scripts/everything-app.md#assemble-one-reply) uses the same train transport for an explicitly fitted collection recipe. A missing label and a real empty page have different outcomes at the press. [Measured table and reply trains](campaign-playtest-report.md#everything-app--one-finished-reply-train)

### Two calls on sixteen sockets

The museum can send a save to Postgres while reads try the cache first. Each row below is one row of sockets. The first cell is socket 1. Socket 6 sends a loaded ticket right and an empty ticket up. Socket 7 turns both a write and a cache miss toward Postgres.

```text
   ·       Cache ↑    Miss ↓      Hit ↓
Intake →   Filter     Belt ↓      Reply
 Reply      Reply     Belt ↓        ·
 Miss ↑     Hit ↑      DB ↓         ·
```

For two independent destinations, select a return well on the upper Call and choose **Share lift**. Both outcomes now reach socket 8. The first Call cannot accidentally feed an error into the second one. **Swap lifts** chooses the other physical well. **Split returns** separates the paths again. All three sockets remain reserved. Sharing never converts a miss into a hit.

### Keep a returning reader from going backwards

The lab's **At least last seen?** Filter compares the newest post on the returned page with the latest post the reader personally received before this request. A first visit has no minimum. A full inbox page can go to No, where the player can fit another Call to the writer. Earlier reads and the actual comparison are available on the pinned request. Latest-page grading compares the returned IDs with the independently measured publication history. [Playtest and saved screenshots](campaign-playtest-report.md#everything-app--the-reader-who-already-saw-a-newer-post)


### Fit a handler on selected hosts

In Everything app, **Carry handler** picks up the selected endpoint. Click another Node.js roof with that endpoint fitted, or find it by name. The grid fits inside the destination’s footprint when its edge fittings still work. A larger copy can grow the roof using the same limits as a drag. Other handlers, cables and hardware capacity stay installed. Put the tool away with Escape. The same-size peer action uses the same fitting rules.

At admission, a request takes the host’s fitted circuit and the available Pod slot. Requests already admitted keep their circuit through an edit. Newly admitted requests use the replacement. Treat this as a live handler fit on a chosen host. The cloud fleet’s separate revision control manages Pod availability. A saved build keeps the installed circuits and roof sizes for the next measurement. [Hybrid rollout playtest](campaign-playtest-report.md#everything-app--which-hosts-should-query-the-post-writer)

On a cloud Node.js host, **Ready floor** provisions Pods for the start of a measurement. Raising it live starts a boot that takes four simulated seconds. **Billing reservations** change the lease cost. The lab admits up to 12 calls per ready Pod per second and measures CPU waiting separately. Follow the first admission refusal from the host to see which request reached it and stopped before any module ran. [Screening capacity playtest](campaign-playtest-report.md#everything-app--keep-the-screening-host-ready)

A power cut clears the host’s running Pods. A restored host provisions fresh copies from its installed handlers. Requests that reach a durable store can still commit while the host is away. Follow an interrupted request on the host or a later request with no app route on the gateway. The same endpoint can run on another wired host with its own Pods and data path. [Host outage playtest](campaign-playtest-report.md#everything-app--spread-playback-across-hosts)

For cross-site calls, select the WAN port to follow the requests interrupted in transit, blocked by an offline link, or refused when the link reached its limit. The route still shows only the services the request actually reached. [WAN playtest](campaign-playtest-report.md#everything-app--keep-the-whole-playback-route-local)

Resending a failed upload carries its upload key and the store chosen for the first Call. Fit an available app to that store to reach the same data through another roof. **Reuse upload receipts** lets the store return a previously committed file before it considers admitting another pair of render jobs. The retry receipt shows both trip time and time since the first send. [Upload retry playtest](campaign-playtest-report.md#everything-app--resend-the-same-upload)


### Query a wired follower

An **Open collection** Call for posts can read the **Live inbox**, the **Primary**, or a **Replica**. Connect the roof to a replica that follows the correct writer. The existing cable and dataset determine whether the Call has a destination. A feed query borrows a connection on the selected PostgreSQL machine, with its own wait and service time. Its result comes from the posts that reached that replica by the time of the query.

On the replica, **Stream commits** makes it take a copy of each committed change over its writer cable. The simulation retains periodic copies for catch-up. A disconnected replication cable leaves the replica's last applied data available to reads. Watch **Posts behind now** to inspect the resulting lag and pin a customer to see what their earlier query actually returned. [Local replica playtest](campaign-playtest-report.md#everything-app--jo-reads-from-a-local-replica)

Use **Hold new reads** to keep a wired spare current while reserving its query pool. Release its hold when it has applied the writer’s data, then hold the original reader to let its admitted queries finish. **Read admission** shows whether the reader is open, held, or still waiting for its first copy. The lease continues while reads are held. [Spare handoff playtest](campaign-playtest-report.md#everything-app--when-should-the-spare-take-reads)


### Route a refused read

On a read-only Call, turn on **Refusal to Miss** and fit the belt to whatever should handle the error. With two reachable replica cables, the Replica Call uses a working reader for its dataset. With neither route available, the Call can produce a local refusal without a network trip. A remote connection-pool refusal must make it back over the request’s actual cable before the Miss lift runs. The receipt records the cause and the time spent.

A successful empty page takes Hit. A successful older page also takes Hit and can run through **At least last seen?**. If the guard falls through to a second query, both queries count toward the original deadline. Compare fitting that second Call with wiring a warm spare and taking the stale read cable out of service. [Replica outage playtest](campaign-playtest-report.md#everything-app--a-dead-reader-and-a-stale-reader)

### Stop waiting for a SQL read

On [Deadline study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=deadline), open Call 1 on app-4. **SQL lead** can bind a Call to a particular wired server for the request’s dataset. **Read deadline (ms)** starts when the request leaves the roof. A reply at the deadline still counts. If nothing has arrived, the Call routes the waiting ticket through Miss. A second Call can use the spare’s real cable. A booked query can still complete and its reply can still cross the original lead. The roof ignores that late result and the customer keeps one delivery and one promise. [Desktop comparison and incident replay](campaign-playtest-report.md#everything-app--how-long-should-a-call-wait)

### Return an empty page

Fit **Empty reply** on a posts-only path to send an empty list without requiring a Call result. It uses the same reply cable as other results. An empty page can satisfy a caller who opened the feed before its first post. Later callers who were owed posts see a stale reply. A severed return cable still loses the reply. A combined ticket still needs its headline even when it has no eligible posts.

## Programming the roof

[Play Rae’s kit service](http://localhost:5173/campaign?chapter=kit-service&goal=1) · [Watch the kit and SQL belts](recordings/roof-transfer.mp4) · [Compare silhouettes](art/roof-transfer.webp) · [See the four playtests](campaign-playtest-report.md#raes-kit-service)

The roof opens on the same platform as the launch dock and the connected services. Follow the pulse to the other end of the fiber. Tap another building to pause and inspect it on the service floor. Return to the roof to continue. **Zoom** moves the whole scene one physical pixel step closer. **Fit** restores the overview.

Two amber tabs mark the machine handling the current ticket. Coral tabs and × mark a broken route. A late delivery can reach the right press and still miss a crew’s deadline. The name sits outside the belt path. **Labels** pins every name for inspection. When a Call offers a cache choice, tap either marked building to change its destination. For [replicated writes](#when-can-the-crew-leave) those marks set how many commits to wait for. The writer still handles reads.

Rae brings a nozzle to replace the fins in kit 1. Her two pickup tickets carry the address alone. Start the line, then watch the three tickets under the tools. Tap a ticket to pause at its inlet. The pilot should receive a receipt, a nozzle and another nozzle. Which belt did each ticket take?

```text
                                    ┌── empty ──→ Reply
Launch dock ──→ Intake ──→ Filter ──┤
                                    └── loaded ─→ Call ──→ Reply
                                                  ↓ ↑
                                              kit storage
```

- **Filter** tests what is on the pallet. Choose Loaded or Empty, then tap the desired belt on the platform. Both outcomes can use the same belt. Drag machines between sockets, tap a Turn to rotate it or fit a different machine.
- **Call** uses the ticket’s action and key. A save lowers the nozzle and raises a receipt after commit. A pickup lowers the empty ticket and raises the stored kit. Found and Miss route the storage result. A second Call cannot save the original payload again once the pallet carries a receipt.
- **Reply** needs a result from storage. A tray with the original part proves nothing about a save. An empty ticket has no copy to return. Disconnecting a belt after a save can lose the receipt while leaving the new part on disk.
- **Service floor** shows the real file mounts, links and shared server. Opening another roof or switching floors keeps the clock in place. All counters run the same program, with their own CPU reservations, moving parts and local files. A change to either roof updates both. Editing rewinds the measurement. Undo restores the previous installation.

The [program adapter](../../app/src/lib/pallet/works/roof-program.ts) saves each socket alongside the physical equipment. [PacketLine](../../app/src/lib/game/resources/packet-line.ts) gives each host a [grid scheduler](../../app/src/lib/game/resources/module-grid.ts). One clock covers local operations, CPU waits, fiber, storage, connection queues and delivery. A Call releases the CPU during storage service. The renderer samples those same events to move the send lift and the two return lifts independently. The Campaign processor runs four times as many local instructions per simulated millisecond as the study below. Disk and cable costs stay fixed.

### Follow a crew through the uplink

[Play the launch uplink](http://localhost:5173/campaign?chapter=launch-uplink&goal=1) · [Watch a full build](recordings/uplink-crews.mp4) · [Inspect a stale pickup](art/uplink-crews.webp)

A crew’s clock starts when it offers a pallet. The dock claims a buffer place for each accepted kit. Only the reader can release one onto the wire. Node.js has a second admission decision when it arrives. Tapping a ticket traces a single request, including one that never reached a server.

```text
                reader       fiber
send places ──────────────→ Node.js Intake → Filter
     │                           │          ↗    ↘
     └─ full → catch tray        │      save      pickup
                                 │      Call       Call
                            rack full      ↘     ↙
                              → loss       Reply → dock
```

Each Call still visits the same Postgres table. If one Reply must accept both streams, a finished Call can hold a pallet while its CPU works on something else. Follow the gold pallet and look for a coral sill on the next machine. Compare the waiting time with the crew’s remaining time, then try changing one return route.

The [uplink replay](../../app/src/lib/pallet/works/uplink-trace.ts) joins the sender, roof and result by the original request slip. An address alone cannot distinguish an early pickup, a replacement and a second pickup. Only after a wrong delivery can the replay point back to a refused write for the requested key and edition.

### One package per row

[Play The blueprint depot](http://localhost:5173/campaign?chapter=blueprint-depot&goal=1) · [Ride a return train and change its query](recordings/depot-verdict.mp4) · [Compare five orders](campaign-playtest-report.md#the-blueprint-depot)

Sol sends an engine drawing. She needs the three newest cone plans that fit her tank. The drawing includes a nozzle, but for this order any nozzle fits. Fitting both keys can hide a plan she needs.

Tap **SQL** on the installed machine. **+ SQL** fits another one. Tap a part or drag it onto the machine. Each slot tells PostgreSQL which field to match against the incoming drawing. The machine reuses Call's cable, independent lifts and return routes. A save still sends the whole row.

```text
Sol → Intake → SQL  ── WHERE tank = drawing.tank ──→ PostgreSQL
                ↑      newest first, LIMIT 3           12 checked
                └────── #4 ← #7 ← #10 ───────────────── 3 fetched
                ↓
               Reply → [#10, #7, #4] → Sol              3 kept
```

- **WHERE** uses equality. Tap a fitted part to remove it. **All rows** clears both slots. Two keys mean both must match. The brass and turquoise tabs show the fitted fields even while the editor is closed. A missing selected field stops a read before it reaches disk.
- **LIMIT** takes the newest matching rows, breaking a tie by highest plan ID. Selecting three before testing a second condition in Reply can leave only two useful plans. The list is complete only when it includes the right revisions in order.
- **Checked** counts rows examined at PostgreSQL. Drag a part to the building to index that field or tap its dial to cycle through the options. A scan visits the whole shelf. An ordered index on either fitted key can stop when enough rows match both keys. Skipped rows still take time. Each save pays to maintain the index. The counter below the dial follows the pilot on disk. It turns gold during a read and holds its last value until the next search. The tray follows deliveries, so it can show a different pilot.
- **Fetched** counts rows that reach Node.js. Every match occupies the return cable, lift, CPU and belts. An empty result sends one control response down Miss without a row.
- **Kept** counts rows accepted by Reply. It checks the pilot’s request independently of SQL and keeps up to the requested number. The tray preserves arrival order while Reply stamps each package. Swipe the train or tap **skipped ›** to see more.

Tap **▶ Sol** to follow her train from the return cable until the crew receives the list. Other requests keep moving. Tap a package in transit to ride just that row from arrival to inspection. Tap a stamped one to freeze it on Reply. Both pistons rise as the lens shows a check, a cross or a bar. The signal clears as the lift lowers the cone.

Try [the same unbanded cone](art/depot-field.webp) with two different tickets. When Sol wants a Reinforced nozzle, row #12 has the wrong part. Pick up **Nozzle** beside the cross. Place it on SQL to compare each incoming ticket’s nozzle with the stored field, or put it on PostgreSQL to order the index by nozzle. The piece stands for the field. Sol can ask for Standard next time without changing the machine. On touch screens, tap the piece and then its destination or drag it directly.

The [amber bar](art/depot-full.webp) means the row fits but the page is full. Compare the number fetched with the number kept. The cable time under the tray adds the transmission slots occupied by skipped rows. Those slots can overlap disk or application work. Rerun the query to measure how much time the customer actually saves.

[Watch the return belt](recordings/depot-reader.mp4). The drum follows work on disk. The rollers beside it follow the outgoing cable reservation. A new search can start while an earlier list is still leaving. The cone’s paint identifies the tank fitting. A gold band marks a Reinforced nozzle. Reply flashes a green check for a keeper, a red cross for a mismatch and an amber bar for a fit that arrived after the list filled.

The last delivery stays on the dock. When the recap goes back to a different missed promise, tap the name over the crane to see the dock’s shipment. For edits, tap a receipt in the tray to see when the customer got confirmation. A saved row can already be visible to readers while that receipt is still traveling.

The depot charges 2 ms to begin a read and 1 ms per inspected row. Each returned row takes a 3.5 ms cable slot plus 4 ms of travel. A half-tile pallet clears the SQL lift in 3 ms. It can wait at the joint until Reply has room. The lift can then raise a second pallet behind it. Reply waits for the entire stream and delivers one ordered list, including when a later car will be rejected.

Watch for the short mint coupling. It joins consecutive cars of the same call between the lift and the next machine. A wait can open a gap. Two pilots can ask for identical cones without their trains joining. Misses and save receipts travel alone.

![Three cone plans on the original Call belt](recordings/depot-train.gif)

One package represents one logical row. These timings are game units for comparing [result size](https://learn.microsoft.com/en-us/ef/core/performance/efficient-querying) and [ordered index access](https://www.postgresql.org/docs/current/indexes-ordering.html). Real protocols may batch rows.

### What the reply means

[Compare a copy and a key](recordings/crew-records.mp4) or [watch the final recall at 1×](recordings/launch-crews-roof.mp4). The belts carry plans. The customer supplies the design. A complete answer can go straight to the replicator. A reference needs a lookup first.

```text
Save an edit ──┐
               ├── Call → Pack → Reply
Collect a ship ┘     ↕
                 saved plans
```

Try changing just **Nozzle** from **Copy** to **Key** in [One shared nozzle](http://localhost:5173/campaign?chapter=launch-crews&goal=2). Count the amber windows during the save, then the green ones during a pickup. A brass tab on a plan means a reference to another record. A second pallet brings its value. Pack files the first sheet until it has everything required for the order. Watch the two closures make an engine and then a rocket. A ready engine skips the first operation. A save receipt passes straight through.

Follow Save or a crew ticket to inspect the corresponding work. Opening the delivered rocket reveals its parts and revisions. The drawings and machines show how the service answers an order. The pilot chooses the design.

- **Pack** resolves the named parts of a plan. A separate spare engine and a whole rocket can use the same saved engine. Keeping copies makes pickup fast. Rebuilding those copies makes a recall expensive. A read that starts before the rebuild finishes can still pick up the old version.
- **Filter** routes by the ticket or the value on the pallet. A cache hit can go to Reply. A miss needs a source. An older read can bring stale data back to the shelf after a change.
- **Call** can put a job on a broker. Its receipt tells the crew that the broker accepted the ticket. Watch the separate pickup and completion at the worker. Adding slots to a different queue leaves the pallet where it was.
- **Reply** returns what reached it. A denied edit still needs a return path. Break the belt after the store refused a write and the customer gets silence. Checking both disks will show that the old copy survived in either case.

Call fits along the edge. Stand in the work area looking toward the rim. The left lift sends the ticket. The round well raises a found value and the square well raises a miss. **Swap** trades their positions. Each return belt runs back into the work area. The three lifts can move independently. An external call lights the channel to its actual fiber jack as the ticket descends. Only the selected return lights on the way back.

See the [carry tests](campaign-playtest-report.md#six-launch-crews) for the measured consequences and alternative designs.

### Follow one job past Reply

[Try the rehearsal](http://localhost:5173/campaign?chapter=launch-replays&goal=1) or [watch the repair](recordings/launch-film.mp4). At 2,200 ms Preview #2 has a receipt and has spent 2,159.75 ms in RabbitMQ. HD #1 holds the only encoder. The same Filter and Call can assign different priorities. A new stamp changes the next pickup once a slot opens. It cannot interrupt the film on the bed.

[ProductionTrace](../../app/src/lib/pallet/works/production-trace.ts) uses the same request object on both sides of the broker. A film number alone would merge the full file and its preview. Worker reservations supply the previous occupant, the pickup and the service interval. The local output and archive write are separate observations. A map renderer with a 620.25 ms deadline finished its local raster at 618.25 and missed the archive by 2 ms. A deadline at 622.25 accepted that same write.

### When can the crew leave?

[Play Two launch sites](http://localhost:5173/campaign?chapter=two-launch-sites&goal=1) · [Watch the four shifts](recordings/two-launch-sites.mp4) · [Inspect both shelves](art/two-launch-sites.webp)

Take the same cone edit through the two settings of one Call. The numbers below are milliseconds since Kai sent it. Each line follows one run.

```text
Local        52.5 writer ┬─→ 66.5 receipt
                         └─→ 139.5 copy

Both sites   52.5 writer ──→ 139.5 copy ──→ 143.5 confirmation ──→ 157.5 receipt
```

Pause at 90 ms. Both runs have the same data on disk. The writer holds v2 and the replica holds v1. Only the first crew already has a receipt. Now imagine losing the writer. Would you trust that receipt to launch?

The lamp nearest the local contact turns green when the writer saves the edit. If a second lamp is fitted, it stays amber until the confirmation gets back. Watch the replica register change before that lamp turns green. A fiber cut in between can leave two good copies and a pilot with no answer.

### Read and cache study

[Play the Node.js workshop](http://localhost:5173/preview/blueprint-library/node) · [Earlier workshop recording](recordings/node-grid.mp4) · [Read the lesson](scripts/node-grid.md)

**Where did the green pipe go?** Bo saved a green pipe for Moth. Redis has no copy. Postgres finds it. The pilot still gets “No record.” Follow the pallet beyond the database. Can the player fix Bo’s answer while preserving both of Rae’s answers and spending at most two Postgres reads?

The museum starts with a 4×4 roof. Intake needs one edge tile. Belts, Filter, Pack and Reply each take one tile. Drag a line across empty sockets to lay a belt. Turn a fitted belt by tapping it with the tool put away. The pallet occupies half a tile along each axis.

Select the leftmost of three free edge tiles for **Call** or **SQL**. On the workshop floor tap a connected building to bind the Call. The row below shows the default order from inside the roof.

```text
Rim        [ Send ] [ Found ] [ Miss ]
               ↑        ↓         ↓
Work area    input    result    result
```

The workshop starts with both Postgres returns feeding No record. Follow Bo’s green pipe and Rae’s empty ticket to their separate wells. Which one needs a Reply?

**Filter** turns a roller bed, raises a guide behind the pallet and pushes it onto the chosen belt. Tap the machine and pick a pipe color or **Any pipe**. Choose a neighboring belt for **Match** and one for **Else**. Both can use the same belt. The module spends 8 ms of CPU time checking the value. Both exits preserve the original address and value. An empty ticket can continue to another lookup. Only the No record machine reports an absence to the pilot.

![The round and square wells beside the send lift, with a color and grayscale comparison.](art/roof-transfer.webp)

### When a ticket spends a read

[Run the museum desk](http://localhost:5173/campaign?chapter=museum-tickets&goal=1) · [Watch the two shelves](recordings/museum-cache.mp4)

An empty ticket asks for a copy. A loaded tray asks to save a change. Both can enter the same Call. A cache can answer the first request. It passes a loaded save along the Miss exit with the part still aboard.

```text
       Ticket → Cache ── hit ──→ Reply
                  │                ↑
                 miss              │
                  ↓                │
               Postgres ── fill ───┘

       Edit → Postgres ── commit ──→ purge travels to Cache
                                           ↓
                                  receipt to the writer
```

The second path shows a direct save with invalidation enabled. A purge removes one address. A clone already in transit still carries the version picked up at the start of its read. A separate address per edition can keep two originals available after an edit.

Tap a numbered ticket to see the operation. The short pale mark on its left appears when the origin finishes a read. A long coral mark means the read exceeded the allowance. The check at the right belongs to the visitor. A correct delivery can have both marks.

When both pockets are occupied, the gold tab indicates which copy a new arrival would displace. Follow the tab on a hit. FIFO keeps the oldest arrival under the tab. LRU moves it to the less recently used copy. **Watch eviction** traces the visitor who lost a copy back to the fill that displaced it.

### Watch two tickets use the same Call

On the [pipe bench](http://localhost:5173/preview/blueprint-library/node), Redis holds the purple pipe. Bo's green pipe comes from Postgres. The two database wells initially feed No record. Replacing the receiver at socket 11 with Reply takes the rush from 2/3 to 3/3 with two database reads. A real miss still reaches No record. Try sharing those returns and check the outcome for the customer with no saved pipe.

The [shared grid](../../app/src/lib/game/resources/module-grid.ts) uses the engine clock, CPU and disk reservations, indexed rows and network hops. Each physical position admits one pallet at a time through a FIFO lock. A busy downstream position holds the load on the previous table and frees the CPU. A Call has separate inlet and return positions. A reply can wait below deck while an earlier result leaves. The [renderer](../../app/src/lib/pallet/works/grid-floor.ts) samples all measured requests together. Each component has a separate sprite and timing, registered to one machine base. See the [bake notes](../../tools/art/lunar/README.md#animation-and-recordings).

The [measurement](../../app/src/lib/pallet/works/grid-reads.ts) checks actual deliveries against each customer’s expectations. An empty response is a delivery. An open belt is a lost request. A second workload with contact lookups uses the same rules and distinguishes a stored empty string from an absent value. The preview exercises indexed reads on two preconnected buildings. The Campaign pairs saves and pickups with the storage fitted on the service floor.

## Read the shape first

![A Blender job on Node.js, a dedicated Blender, a Celery platform and a dedicated FFmpeg at the same scale](art/platform-roles.png)

| What you see | What it does |
| --- | --- |
| Node.js, 4×4 by default | Takes requests and runs installed tools. The speed dial shortens each CPU operation. |
| A second floor | Copies the fitted tool and adds a lane. Edits on the roof apply to all floors. A host failure takes down the whole stack. |
| 4×4 Celery | Runs subscribed work. The press and its pickup positions sit above the deck. |
| 2×2 Blender or FFmpeg | Runs a specific task. Each occupied cassette represents a real slot. A green reel belongs to FFmpeg. |
| FFmpeg + S3 | This combined machine keeps its 3×3 foundation for the archive drawer and eight ports. |

The screen projection uses 24 by 14 art pixels per tile step. The widths are 192, 144 and 96 pixels at native scale. Positions, cable anchors, selection corners and construction previews use the same footprint. Two floors share an 88-pixel steel frame. A second frame supports a third floor.

## Play the two rushes

Select Node.js, pick up its local tool and click its seat on the roof. Removing the tool sends future jobs to RabbitMQ. Place a worker, rent two slots and draw fiber between RabbitMQ and the worker. Leave it disconnected for one run first. The host can serve all four lookups while its four background jobs sit in the broker. Removing the worker or changing the floor count updates the lease. Undo restores the installation.

Both [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1) and [Scan rush](http://localhost:5173/campaign?chapter=upload-intake&goal=2&extra=1) ask for four lookups within 80 ms each and four jobs by their individual deadlines. Each cell shows timely lookups followed by timely jobs.

| Design | Rent per hour | Preview | Scan |
| --- | ---: | ---: | ---: |
| Local, one 1× floor | $8 | 1 + 2 | 1 + 2 |
| Local, one 3× floor | $24 | 0 + 4 | 4 + 4 |
| Local, three 1× floors | $24 | 4 + 4 | 4 + 4 |
| Two disconnected workers | $20 | 4 + 0 | 4 + 0 |
| One subscribed worker | $14 | 4 + 3 | 4 + 3 |
| Two subscribed workers | $20 | 4 + 4 | 4 + 4 |

At 1×, accepting a job takes 10 ms. A lookup takes 20 ms. A preview needs 500 ms and a scan needs 160 ms. The lookup arrives 50 ms after the background job. At 3× the first preview still occupies the CPU until 170 ms, past the lookup deadline at 130 ms. A scan frees it at about 56.67 ms. Three floors let another lane start the lookup immediately.

A separate worker costs $6 per slot. With a 1× app and a free worker the first job spends 10 ms on intake, 4 ms reaching RabbitMQ and 4 ms reaching the worker. It finishes at 518 or 178 ms. Moving buildings leaves both hops unchanged. In the quiet shifts [Preview on a budget](http://localhost:5173/campaign?chapter=render-farm&goal=1&extra=1) and [Scan on a budget](http://localhost:5173/campaign?chapter=upload-intake&goal=1&extra=1), one local CPU finishes all eight requests for $8. An idle rented worker puts the same installation over budget.

## Try the same ideas on different work

- In [Two at the gate](http://localhost:5173/campaign?chapter=morning-edition&goal=2&extra=1), the first two requests arrive together at 4 ms. A faster processor still has just one place. A rack or a second floor admits both pairs. The replication cable updates the shelf. The public query cable sends reads there. Sending Rae to that same shelf returns the old kit. Sending her receipt to the primary while visitors use the replica clears 8/8 for seven credits.
- In [The second host](http://localhost:5173/campaign?chapter=guestbook&goal=1&extra=1), local files save two hops on the first host, 45 ms versus 53 ms. The other host still holds v1. SQLite scores 1/2, a shared PostgreSQL database scores 2/2 and releasing that database with remote reads selected scores 0/2. In [One file, twelve kits](http://localhost:5173/campaign?chapter=catalog&goal=1&extra=1), a single local drive scores 3/12 and the two remote drives score 12/12.
- [Video Site](flight-workshop.md#follow-a-build-from-rabbitmq-to-s3) has two safe $43.64/hr builds. The local encoder frees the CPU while S3 finishes the write. The dedicated build serves reads sooner and finishes one fewer package.
- [Agent platform and Four judges](worker-contention.md) use measured API reservations. A local review now competes with registration and polling. Excess polls can fill the eight-place intake before workers finish the job.

The separate speed and floor controls appear together in the rushes and the replica experiment. Other chapters keep their existing equipment and budgets. Admission limits come from the installed slots and waiting space in the relevant workload. The eight-place intake belongs to the polling exercise.

## Earlier worker study

The [earlier worker recording](recordings/inside-node.mp4) shows retired hardware. Use the desktop captures above for current fittings.

| Seconds | Follow |
| ---: | --- |
| 0–4 | Preview intake and lost count |
| 4–10 | Three floors working on the same host |
| 10–14 | Local SQLite |
| 14–17 | FFmpeg on the application |
| 17–21 | Local refund |
| 21–26 | Return drawer and send positions |
| 26–29 | Standalone Blender |
| 29–32 | Celery |
| 32–36 | FFmpeg A |

Record with `node tools/art/lunar/record-pace.mjs local`. The desktop recording contains 1,080 frames at 30 fps. In a fresh browser profile, check clicks, drag placement, cables, pause, resume, Undo and reload.
