# A small recipe tree for Node.js

For the next design, see [The blueprint library](blueprint-library.md). It starts with one pipe color per rocket and separates customer designs from the player’s storage layout. This page records the earlier two-input recipe experiments.

**Pilot the Engine and Rocket first.** An Assembler turns two inputs into one reusable part. A player can ship that part, save copies or feed it to another Assembler. The interesting decisions are which records to pair and when to do the work. A board can supply finished engines so a player studying indexes can start halfway up the tree.

| Input A | Input B | Output |
| --- | --- | --- |
| Fuel tank | Nozzle | Engine |
| Engine | Nose cone | Rocket |
| Capsule | Solar array | Satellite |
| Rocket | Fins | Guided rocket |
| Guided rocket | Satellite | Launch kit |

This bounds the art at six existing parts and five finished shapes. Each output fits one well. The deepest path takes four presses. Give each pair of input kinds one result, reject cycles and keep the existing CRUD requests for packages, blueprints and receipts.

## The parts catalog labs

[Start Six rockets](http://localhost:5173/campaign?chapter=product-catalog&goal=1&extra=1) on the development server or clear **New parts** in New Grad chapter 5, **The expanding catalog**, and select **Extra shift**. Use **Next lab** to carry your design forward. The three labs use their own saves. [Watch the nozzle correction at 1×](recordings/rocket-crafting.mp4).

[Compare all six parts and the assembled rockets](art/rocket-comparison.png) or [watch the press close up at 1×](recordings/rocket-press.mp4). The close-up cuts from the initial order to the batch after the nozzle change. Look for the tank and bell meeting under the jaw, then the painted nose descending onto the same engine. The side fins, twin bells and paired boosters distinguish three engine versions. The nose color varies independently. The controls show the current delivery. Different records can share the same shape, so use the key tags to identify the source row.

All six crews use one PostgreSQL database. **Copy** embeds a value in the parent plan. **Key** stores its identity. The press can resolve a key inside a copy, so an engine can carry a real tank and a tag pointing at a shared nozzle. Open **Rocket plan** and **Inside engine** to see which fields contain tags. The pips on a tag identify its row. A key between tables can be a foreign key. An embedded document can also carry an identifier that the application resolves.

A correction rewrites each changed row once, including parents with embedded copies. A tag stops that propagation. The floor shows the parts being replaced, then the rows saved and rows read per rocket. **Trace** on a missed save steps through those writes. On a missed launch it goes to the last crew joining the PostgreSQL queue.

| Shift and layout | Rows written | Rows per rocket | Save | Last rocket |
| --- | ---: | ---: | ---: | ---: |
| Six rockets · engine and nozzle keys | 3 | 3 | 29 ms | 328 ms |
| Six rockets · all copies | 3 | 1 | 29 ms | 176 ms |
| One shared nozzle · all copies | 9 | 1 | 71 ms | 176 ms |
| One shared nozzle · nozzle key inside a copied engine | 1 | 2 | 15 ms | 232 ms |
| Two parts at once · keep the nozzle key | 6 | 2 | 50 ms | 232 ms |
| Two parts at once · tank and nozzle keys | 2 | 3 | 22 ms | 328 ms |
| Two parts at once · shared engine key | 4 | 2 | 36 ms | 232 ms |

The first deadline rewards one read per crew. The second rewards updating the nozzle once. The third rewards sharing the intermediate part. The updated tank and nozzle both affect one of the same engine rows, which therefore needs just one rewrite. All 16 layouts per shift deliver the right revisions. Only the observed deadlines distinguish them. [The scenario script](scripts/kits-product-catalog.md) lists the fictional service costs.

These first three shifts isolate data layout. The press assembles a physical rocket on every read, even when one row contains the entire blueprint. The current workloads serialize the edit before the rush. The resource tests also exercise duplicate books with a shared cover, missing keys, invalid recipes and stale commits.

## The repair shop

[Play Two spares](http://localhost:5173/campaign?chapter=indexes&goal=1&extra=1) after Junior’s **A changed nozzle**, then use **Next lab** for **Repairs first**. [Watch the 1× desktop run](recordings/repairs-first.mp4). Each engine now has two customers. Repair crews order the engine itself while launch crews want a whole rocket. Watch two spare engines rise into their own wells. The other six wells hold the rockets.

Tap the engine at the end of the Node.js recipe to choose **On order** or **On save**. On order puts the press on the read path. On save stores the finished engine, a small example of a materialized view. Saving a key still preserves the recipe. A change to the value behind the key also requires refreshing any finished product built from that value.

| Shift and layout | Press | Save | Both spares | Last rocket |
| --- | --- | ---: | ---: | ---: |
| Two spares · copies | On order | 71 ms | 60 ms | 208 ms |
| Two spares · nozzle key | On order | **15 ms** | 92 ms | **296 ms** |
| Two spares · engine key | On order | **29 ms** | 60 ms | **264 ms** |
| Repairs first · engine key | On order | 36 ms | 60 ms | 264 ms |
| Repairs first · nozzle key | On save | 158 ms | 48 ms | 156 ms |
| Repairs first · engine key | On save | **100 ms** | **48 ms** | **252 ms** |

Both highlighted designs clear the first shift. One saves 14 ms sooner. The other gets the last rocket out 32 ms sooner because each repair crew skips a lookup in front of the same line. Switch between them and compare both clocks on the floor.

The second shift adds an urgent repair deadline and updates the tank as well. The shared engine design now spends 40 ms fetching two plans, 24 ms pressing two engines and 36 ms saving four rows. Engine-only orders need no press time and each rocket needs just one stroke. Putting finished engines in all six plans speeds up launches but fails the save deadline. All 32 layouts per shift were replayed against the same orders. The same press and database process both products. See [the workload and assumptions](scripts/kits-indexes.md).

### When an order overlaps a rebuild

The first five shifts send the rush after the edit. In controlled replays the same crews leave earlier. A request joins the database queue on arrival. The version the crew expects and the parts PostgreSQL supplies are read independently when service starts. A later commit leaves a rocket in transit intact.

For example, using the shared finished engines in **Repairs first**, a crew sent at 220 ms reaches PostgreSQL at 228 ms. The four writes committed together at 224 ms, so the first spare already contains the replacement tank and nozzle. Move the rush up to 160 ms and all eight reads reach the database while the press is still rebuilding. These crews accept the version current at pickup, so the old plans ship correctly. The write batch waits 196 ms, taking the save from 100 to 296 ms.

### Orders during a rebuild


Two optional Junior shifts reuse the shared PostgreSQL lane, the press, the launch dock and the five fittings from Repairs first. The engine schedules arrivals and commits, then snapshots stock at the start of each read. The application compares each component against the crew's specification. The scenario supplies the revisions the crews require, when orders leave, which rows change and the deadlines. The initial test rocket still uses the original plan.

The question for the player is whether the read reached the shared lane before the write. A delayed read can pick up a new part even if the request left before the save finished. A read that started earlier keeps its old revision through assembly and delivery. Changing a deadline must leave all events intact.

[Play New tanks only](http://localhost:5173/campaign?chapter=shared-machine&goal=1&extra=1) or [play The launch window](http://localhost:5173/campaign?chapter=shared-machine&goal=2&extra=1). Both are extra shifts in the Junior chapter **The shared machine**. [Watch the two rushes at 1×](recordings/orders-during-rebuild.mp4). In the first 16 seconds, four clamps close around obsolete cargo. The second run queues the first read behind a save and delivers eight current orders.

| Rush | Layout | First read | Commit | Stale orders | Spares | Last rocket |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Tank only | Copy engines, nozzle key, press on save | 164 ms | 327 ms | 4 | 70 ms | 178 ms |
| Tank only | Share engines, copy parts, press on order | 146 ms | 146 ms | 0 | 64 ms | 268 ms |
| Tank and nozzle | Copy engines, both ingredient keys, press on save | 238 ms | 436 ms | 8 | 48 ms | 156 ms |
| Tank and nozzle | Copy all, press on save | 266 ms | 266 ms | 0 | 76 ms | 184 ms |

First read and commit are measured from the start of the shift. The two deadlines run from the rush order. Equal timestamps mean the commit took effect before the read. A spare or rocket with two old parts counts as one stale delivery. The preflight rocket has a separate order. This exercise models one serialized database lane and one press. Other schedules and consistency rules can change which revision a reader observes.

Exhaustive tests check the 64 builds. Each of the three promises rules out a design that meets both others. In the second shift, copying all parts and pressing on order misses only the 204 ms rocket deadline by 4 ms. Using a nozzle key and pressing on save misses only the spare deadline by 8 ms. Keeping both ingredient keys makes the order fast enough but stale.

## Original interaction sketch

1. Tap the ghost of the requested Rocket. It opens into two sockets showing Engine and Nose cone. Tap Engine to see Tank and Nozzle. Back closes one level. Show just the current pair in the existing packet inspector.
2. Put Clone behind an Assembler on Node.js. The saved Engine slides into one socket. Connect the other input to a cone lookup over fiber. A matching pair of shapes previews the Rocket. Connector and stripe gauges on the press determine which rows actually meet.
3. Run. Each admitted pair occupies the press. A bad pair stays split on its tray and counts as a shipped error. An absent input leaves a ghost. Tap a finished part to unfold its receipt and trace each actual input to its key, revision and source. Inspection costs no simulated time.

## Two different puzzles

**The spare nozzle · join cardinality.** Use the [existing two tanks and three nozzles](../../app/src/lib/pallet/works/join.ts). Connector alone admits the spare too. The customer gets two engines and one unwanted pair in 248 ms. Add the stripe gauge and only two pairs reach the press, finishing in 208 ms. Preserve every match and its 40 ms reservation. A recipe that silently discarded incompatible rows would solve the puzzle for the player.

**Launch window · fan-out.** In an optional shift, move the same press to the write path before saving, or fit it after Clone on the read path. A cone edit touches 256 boxes. An engine can be prepared from less widely shared parts. Try saving finished Rockets, assembling on demand, then saving Engines and adding fresh cones on read. Check real queue debt, writes and timely, current deliveries. In the [original six-part trial](rocket-kits.md), fetching everything achieved 37.50% within 200 ms. Prepacking five parts and fetching the cone achieved 100% with 32 updates. Measure the new workload separately once the press costs time.

For a second data domain, try the same two-input receipt on [The interrupted pair](../../app/src/lib/pallet/works/kit-line.ts). A stock slip and payment slip with the same order ID form shipping clearance. A restart can lose one slip. Keep the existing durable gate and its duplicate handling. Reuse the inspection gesture with paper stamps, without adding rocket parts or making every pair of events a join.

## Further experiments and checks

- **Scenario** supplies recipes, available masters and independent expected orders. Keep existing saves, part IDs and goals. Start with an optional shift.
- **Application** attaches a recipe ID and the two actual input references to a result receipt. Preserve the stable row key and child revisions through saves and clones. [Leaf IDs](../../app/src/lib/game/resources/order.ts) stay 0–5. Color and delivery attempts carry no identity. A stale child fails freshness even if the finished shape looks right.
- **Engine** retains the clock, service reservations, queues and stores. Replay the existing join at seed 7143 before adding new work. Compare both designs above. In The orange order, verify four distinct rows after the edit even when two Rockets look identical. Check desktop at 1×. Keep ordered feeds, per-slot replacement and equality joins distinct.
