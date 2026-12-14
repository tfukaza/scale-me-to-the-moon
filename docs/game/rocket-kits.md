# Rocket kits • seeing the contents of a request

[Play the 19 New Grad kit levels](http://127.0.0.1:5197/preview/pallet-works?mode=kits) · [Level review](new-grad-kits.md) · [36 measured goals](new-grad-kit-results.md)

[Play from the start](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=1) · [Launch window](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=2) · [Twin engines](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=3) · [The spare nozzle](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=3&extra=1) · [Watch 50 seconds](recordings/kits.mp4)

## A blueprint can contain another record

[Play The orange order](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=4) · [Engine recall](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=4&extra=1) · [24-second animation](recordings/blueprints.mp4) · [Rows](construction-images/blueprint-rows.png) · [Assembled models](construction-images/blueprint-assembly.png) · [Phone edit trace](construction-images/blueprint-phone.png)

**One well holds one blueprint.** Read each well from top to bottom. Model S in the first well uses cone X and engine B. An embedded field holds the miniature component. A reference holds a metal tag with the same one, two or three dots as its master on the parts rack. Tap **Blueprint rows** and **Delivery** to compare the records read with the models actually shipped. Each completed craft occupies 14–16 by 25 native art pixels, including its nose and engine. A six-position case still fits six complete products.

**Try the failed edit first.** Run the installed design, then select **Trace edit**. The two-dot cone Y serves rows 3 and 4. When it turns orange, the query should return four distinct models instead of two. Two now look alike but have different model IDs. Follow the green lights as the edit reaches each copy. Add a cone index in PostgreSQL and repeat. Violet lights show the newly required index updates. Then try linking a part in Node.js.

| The orange order | Save | Slowest reply | Explanation |
| --- | ---: | ---: | --- |
| Embed both, scan | 33 ms | 84 ms | The change writes the master and two embedded copies. |
| Embed both, cone index | 51 ms | 68 ms | Two index entries move when the copied color changes. |
| Link cone, embed engine, scan | 15 ms | 108 ms | Only the master changes. Each search still reads six blueprints. |
| Link both, cone index | 15 ms | 116 ms | Another join reads three engine rows per query. |
| Link cone, embed engine, cone index | 15 ms | 92 ms | The index keys stay stable. Two matching cone IDs lead to four rows. |

The promises are a 16 ms acknowledgment and a 96 ms deadline per crew. All twelve combinations returned the right models, and only one met both deadlines. **Engine recall** changes the edited part and the filter to violet twin engines. The previous design now takes 33 ms to save and 108 ms to serve the last crew. Embedding the cone, linking the engine and indexing the engine key recovers 15 ms and 92 ms with the same tools. The winner depends on which component changes and which one customers search for.

These are deliberately small game workloads. A master write takes 7 ms. Each copied row takes 7 ms and each changed secondary key adds 9 ms. The edited design already knows its dependents. A lookup costs 2 ms plus 2 ms per blueprint or part row inspected, including each input to an in-memory join. The cost model treats a selected index as a direct path to its matching rows. It leaves out index construction, storage, page layout and the optimizer. The last of four concurrent requests waits for three earlier database turns. The Node.js press has 12 ms for assembly. Its single working head illustrates one member of a returned set. Exact identities and both components of every model are checked against an independent order.

The [component catalog](../../app/src/lib/game/resources/component-catalog.ts) uses RowStore and a shared equality join. The [application and profiles](../../app/src/lib/pallet/works/blueprints.ts) supply the two tables, stable bindings, change, query, timing and targets. [Tests](../../app/src/lib/pallet/works/__tests__/blueprints.test.ts) check all 24 layouts across both workloads and reuse the catalog with book covers and bindings. The player can mix a copy and a link in one blueprint. Recursive subassemblies, arbitrary schemas, and a player-built query tree remain open research questions.

## The first three experiments

Can you explain why a fast delivery is wrong by opening its box? The first two boards use the same request, queue, lookup and cache machinery as [Landing day](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=2). Instead of asking which strategy to use, each board gives the player six objects and two independent places to put a filter. The third board changes what it means to combine records.

Try **Next box** in Launch window, then switch between **Saved box** and **Delivery**. These are two views of one crew's actual request. The first shows the stock at the time of the read, even when the player skipped the saved box. The second shows what arrived after all lookups. Inspecting a box costs no simulated work. The reply time stays fixed. A ghost in a saved box means free space. A red cross on a ghost means a required part never arrived. A red cross on a solid part means that an old revision arrived.

The cutaway uses a separate close-up camera. Tap it on a small phone to split the same six wells across two rows. The machine floor keeps one orthographic pixel grid and the original fiber routing. A longer cable still takes the same four simulated milliseconds per hop. The larger view is especially useful when a tiny change of connector or version decides whether a shipment is valid.

## What the player builds

| Workshop action | Backend operation | What has to stay true |
| --- | --- | --- |
| Store a new master | Put by identity and revision | An older delivery cannot reverse an update. |
| Select shapes at RabbitMQ | Filter and distribute on write | A change generates one job per linked box, including crews that never order. |
| Fit the box pickup at Node.js | Read a prepared view | One lookup retrieves a snapshot. Its contents can lag. |
| Select shapes at Node.js | Fetch masters on request | A clone leaves the original intact. Each selected lookup occupies service capacity. |
| Keep or purge a shared copy | Cache a read and invalidate on write | Fast retrieval of yesterday's part still fails today's order. |
| Fit copies into typed wells | Merge by slot | On overlap, the newest version of a part wins. In the newsletter, distinct publication IDs survive and sort newest first. |
| Bring two stamped pieces to the press | Equality join | Every matching pair is emitted. Two matches for the same input can produce surplus assemblies. |

The difference between a box and a newsletter matters. A new nose cone replaces the previous nose cone. A publisher's second post can coexist with the first. A generic “merge” needs a declared identity and ordering rule. A join has different semantics again. It makes new combinations of compatible records.

## What happened

These are measured runs of the same six-second inputs for each design on a given board, using seed 7143. The 200 ms check includes both completeness and freshness. Box updates count completed inserts during the measurement. A separate pending-work check prevents a backlog from looking cheap.

| Board and build | Complete within 200 ms | Box updates | Slowest update | Pending |
| --- | ---: | ---: | ---: | ---: |
| A single order, prepack everything | 33.33% | 215 | 4,000 ms | 73 |
| A single order, fetch all six on demand | 100% | 0 | — | 0 |
| Launch window, keep fetching all six | 37.50% | 0 | — | 0 |
| Launch window, prepack five, fetch the nose cone | 100% | 32 | 330 ms | 0 |
| A bigger fleet, carry that design forward | 95.24% | 48 | 650 ms | 0 |
| A bigger fleet, fetch tank and nose cone, keep copies for eight seconds | 28.57% | 16 | 330 ms | 0 |
| A bigger fleet, purge those copies on change | 95.24% | 16 | 330 ms | 0 |

The nose cone is the celebrity. One master fits 256 boxes. The other parts initially fit 16 each. In the rush, crew 4 gets all six parts in 258 ms when every part needs a lookup. With five prepacked parts and no nose cone route, even crew 8 gets a reply in 98 ms, but it is missing a part. Giving that crew one direct lookup alongside its saved box makes the answer complete in 178 ms.

In [A bigger fleet](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=2&extra=1), the tank now fits 32 boxes. The prior design meets the customer target but misses both the 40-update budget and the 500 ms update limit. Fetching the two most widely shared masters on request without caching yields 85.71%. A cache helps on repeat reads only when freshness is handled.

### A join you can see

Two tanks arrive in diamond, circle order. Two nozzles arrive in circle, diamond order. The blueprint requires one engine of each connector. The response is checked against independent part identities.

| Left and right keys | Candidates | Correct | Unwanted | Visible consequence |
| --- | ---: | ---: | ---: | --- |
| Position and position | 2 | 0 | 2 | Each pair recoils under the press. |
| Same constant on both sides | 4 | 2 | 2 | Two engines seat and the spare halves still occupy red trays. |
| Position and connector | 0 | 0 | 0 | The two kinds of marks have no common value. |
| Connector and connector | 2 | 2 | 0 | Two assembled engines arrive in 184 ms. |

A constant is shared by every record. It is deliberately different from SQL NULL. The press uses a 40 ms reservation per candidate pair, so sending everything through also takes longer.

### A spare that fits twice

[Play the extra shift](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=3&extra=1) · [Press and order](construction-images/kits-spare.png) · [Enlarged phone view](construction-images/kits-spare-phone.png) · [Watch the last 15 seconds](recordings/kits.mp4#t=35)

The customer wants a one-stripe diamond engine and a two-stripe circle engine. The extra nozzle has a diamond connector and two mint stripes. **Which tank would take it?** The answer changes with the mark you choose. Fit gauges on Node.js to decide which marks must agree. Removing every gauge lets every pair through.

Run the installed build, open **Trace joint** and look at the bright well. Both parts have blue diamonds. The tank carries one stripe and the nozzle carries two. The press stops with the two halves apart. The join still shipped that row to the customer. A red cross counts that single incompatible row. Step forward and the next nozzle fits the same tank. Step back and the same mismatch returns. Remove the first gauge and try a different one. Can you predict where the red cross will move?

| Gauges | Correct | Unwanted | Delivery | What happened |
| --- | ---: | ---: | ---: | --- |
| None | 2 | 4 | 368 ms | Every tank meets all three nozzles. |
| Position | 0 | 2 | 208 ms | Both positions pick the wrong nozzle. |
| Connector | 2 | 1 | 248 ms | The first tank also picks the spare. |
| Stripes | 2 | 1 | 248 ms | The second tank also picks the same spare. |
| Position and stripes | 0 | 1 | 168 ms | Only the spare gets through. |
| Position and connector, with or without stripes | 0 | 0 | 128 ms | Neither wanted pair shares a position. |
| Connector and stripes | 2 | 0 | 208 ms | Both engines seat. The spare stays behind. |

Here the **compound key** is the pair of connector and stripe count. Comparing another field can discard valid rows, even when the answer arrives faster. One tank occupies each bank of three wells. The nozzle number determines the column. A blue mark shows a skipped comparison. Only shipped pairs fill the final case. Every finished engine stays inside one well.

The [press application](../../app/src/lib/pallet/works/join.ts) compares each of six candidates for 2 ms and reserves 40 ms for each admitted pair. The last input arrives at 112 ms. Four more milliseconds carry the reply. Those are workshop costs for illustrating the consequences of output size. A database optimizer can choose a different execution plan. The [tests](../../app/src/lib/pallet/works/__tests__/join.test.ts) reuse the same tuple key for invoices numbered separately by region. Joining on invoice number alone produces five rows. Including the region retains both line items of the right invoice. No deduplication is necessary.

## What to keep and what to test next

**Keep the visible before and after.** The most useful question for a player is “which of these six parts would change if you removed this cable or filter?” Correctness, service time and write work are independently observable. The recording shows the same box before and after lookup at 8–9 seconds, stale and fresh shared copies at 10–20 seconds and three ways to operate the press at 20–35 seconds. At 35–50 seconds the same spare lands in two different wells before it disappears from the shipment.

**Give each operation a second use.** The [tests](../../app/src/lib/pallet/works/__tests__/packages.test.ts) combine local price sheets with a shared sale for two branches, and join invoices with multiple shipments. They also cover older writes, overlapping copies, an unused saved box, renamed menus, repeatable seeds and grading changes. The [store and join](../../app/src/lib/game/resources/package-store.ts) have no artwork, story text or curriculum IDs. The [application](../../app/src/lib/pallet/works/packages.ts) resolves the fitted pieces into typed choices. The existing engine and service lanes own timing. The [case](../../app/src/lib/pallet/works/case.ts) reads snapshots.

**Ask for a prediction before the next run.** A correct final setting alone is weak evidence. There are only eight possible builds. A stronger test asks a new player to identify which tank will take the spare when the active gauge changes, then give the equivalent key for a second dataset.

**Retain separate infrastructure mechanics.** A connector match says nothing about admission, lock ownership, retry identity, or whether a job receipt survived a crash. A small vocabulary for manipulating data can coexist with independent rules for time, contention, permissions and durability. The pilots use fixed six-part orders, two connector types, a single press and one representative clone action per response. The case shows every returned slot. The store and queue still transport compact cartons. These boards test a direction for the [88-goal study](works.md). The other goals retain their existing presentations. Independent agent playtests establish solvability and expose friction. Human transfer and long-term enjoyment remain open questions.
