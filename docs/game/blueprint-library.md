# The blueprint library

**Database gameplay specification · tables, contracts and endpoints**

[Play the pipe tutorial preview](http://localhost:5173/preview/blueprint-library) · [Try Disassemble](http://localhost:5173/preview/blueprint-library/disassemble) · [Try the Join experiment](http://localhost:5173/preview/blueprint-library/endpoints) · [Read the lesson](scripts/pipe-library.md) · [Compare the existing Campaign](campaign-architecture.md)

**The customer designs the rocket. The player decides how to store it and find it again.** Every port has a replicator. A customer can save a plan at one port, print a spare at another, change one detail and order the same ship again. The test of a design is what a later caller gets back.

The pipe lesson is a working, step-by-step preview. The three machines are a still illustration. The orders, key choices, drawers and returned colors run through the shared game engine. Further previews test schema contracts on writes and joined reads across tables. In the [Node.js workshop](http://localhost:5173/preview/blueprint-library/node), route a missing copy to another building with the [same Call module](node-platforms.md#programming-the-roof). The [Campaign depot](node-platforms.md#one-package-per-row) uses the engine contract on a real roof. Choose a field on Call, then watch every matching row cross the cable and reach Reply.

The Campaign uses the same part vocabulary for [The blueprint depot](node-platforms.md#one-package-per-row). Fit a tank or nozzle key to SQL to read its value from each incoming drawing. Fit both to require both matches. The ordered index belongs to the table and has a cost on every save.

## First minute · Which pipe was mine?

Rae parks **Moth** at South Rim. She sends the desk a design for a purple pipe. The server files the color in one database. When Rae returns empty-handed, she can tell the desk her name and the rocket’s name. She expects the desk to remember the color.

Start with the server and both cables installed. The player can change one thing. **Which fields does the server stamp on the drawer?** A save fills an empty drawer or replaces its contents. A read opens the same address and leaves the contents there. The empty stamp always opens one shared drawer.

```text
                              Server stamp           Database drawer
SAVE   Rae · Moth · purple ──▶ [ Rae ][ Moth ] ────▶  (Rae, Moth)  purple
       receipt             ◀───────────────────────  committed

READ   Rae · Moth ·   ?    ──▶ [ Rae ][ Moth ] ────▶  (Rae, Moth)  purple
       replica · purple    ◀───────────────────────  original stays
```

The color belongs to the value. The returning pilot doesn’t supply it. Both stamp pieces are available immediately. Let a good first design keep working.

| What the player sees | What changes | What to ask before printing |
| --- | --- | --- |
| Rae saves purple and reads Moth back. | Even one shared drawer works. | Where is the original after printing? |
| Bo saves a green pipe for **his** Moth. Rae and Bo both return. | A second owner shares a rocket name. | Did Bo just replace Rae’s drawing? |
| Rae saves orange for **Kite**, then asks for Moth and Kite. | One owner has two rockets. | Which drawer did Kite use? |
| Rae replaces Moth’s pipe with green. Rae checks Moth and Kite. Bo checks his Moth. | Two independent records now look identical. | How many drawers changed? How many remain? |

“Owner” is a unique account handle here. Each owner reserves a rocket name within their account. Under those rules the pair is a **composite key**. Teach that term after the first collision. The player should be able to predict what another save will replace.

Freeze the drawer after Kite arrives. The same three fields have two different jobs.

| Owner · key | Rocket name · key | Pipe color · value |
| --- | --- | --- |
| Rae | Moth | Purple |
| Bo | Moth | Green |
| Rae | Kite | Orange |

For the first lesson one pipe position is implicit. When a rocket can carry two different pipes, ask the player what else the caller must specify. The answer could be a slot within the plan or a third field in the address. Both should be possible.

![The pipe lesson after Bo saves green. The shared drawer sends Rae the wrong pipe.](art/pipe-library.png)

### What the preview measures

[The twelve orders](../../app/src/routes/preview/blueprint-library/orders.ts) contain four writes and eight reads. Changing a stamp replays all orders up to the current one from an empty database. Back steps through the evidence. A live data migration is a separate lesson. A save receipt confirms the write and a later print checks the returned color independently. Every read counts, even if two colors happen to match at the end.

Each [pilot](user-system.md) remembers their last confirmed save for the full owner and rocket pair. Open **Customers** and select a pilot to see **Happy visits**. With one shared drawer Bo gets 3 of 3 orders right while Rae gets 6 of 9. With both stamps each pilot gets every order right. The same clients can [check a preview job](http://localhost:5173/preview/blueprint-library/clients) or [compare newsletters](http://localhost:5173/preview/blueprint-library/newsletter).

| Stamps fitted | First wrong print | Wrong prints | Final drawers |
| --- | --- | ---: | ---: |
| None | Rae gets Bo’s green pipe | 3 | 1 |
| Rocket name | Rae gets Bo’s green pipe | 2 | 2 |
| Owner | Rae gets Kite’s orange pipe | 2 | 2 |
| Owner + rocket name | All correct | 0 | 3 |

Keep the first lesson about identity. Each response took 53 simulated ms with seed 7143, the stock route and arrivals 100 ms apart. There is no deadline, inventory, price or bonus for matching a preferred layout.

## Keep the rocket. Change who’s asking.

A bigger spaceship would still be a strange thing to order in halves. A **repair desk** already owns the other half. Make the same design useful to several people. Use the request slip as a stencil over a saved plan. Open windows mark exactly what the caller wants back.

| Caller | Order | Return |
| --- | --- | --- |
| South Rim mechanic | “Moth is here. Print its pipe.” | One pipe from the saved engine |
| Transfer dock | “We have the nose assembly here. Send the body and engine plans.” | Two named subtrees for a refit |
| Departure gate | “I left Moth at home. Print the whole ship here.” | One complete replica of the requested edition |
| Fleet browser | “Show my ten most recently saved rockets with names and engine previews.” | Ten distinct designs at most, in order. No physical ships |
| Museum | “Reproduce the Moth that flew on opening day.” | The pinned edition, even after a catalog correction |

An engine saved on its own can also be printed by its own ID. That is a different query from finding the engine **through Moth**. A request for two fields can be a transfer of data. Only the receiving terminal decides whether to print the result. Printing is instant in this model. Reading, joining, encoding and transporting the answer consume resources.

## One vocabulary for the entire game

Fix the **allowed shape of customer data** globally. Give players freedom over **where each value lives**. A scenario can exercise a subset of the catalog or preload common assemblies. It cannot invent a new slot, combination rule or database behavior.

| Type | Required slots | Optional slots | Values |
| --- | --- | --- | --- |
| Pipe, valve | — | — | Purple, green or orange, with one, two or three bands |
| Tank | — | — | Standard, reinforced or cryogenic |
| Nozzle, chamber, cone, body | — | — | Standard or reinforced |
| Engine | Tank, nozzle, pipe and chamber A | Chamber B and relief valve | One or two chambers, each with its own variant |
| Rocket | Cone, body, engine | — | One occurrence per named slot |

This is a game catalog, independent of real propulsion engineering. The first exercise stores just the pipe at a known location on each rocket. No hidden full ship is necessary. An engine exercise can begin with a complete customer-supplied engine. A first rocket can arrive with its body already supplied. Use one shared catalog validator for kinds, multiplicity, missing required fields and cycles. A fitting prevents an invalid configuration. The player never has to choose a customer’s colors.

A **slot** is a field, a **variant** is a value, and an **ID** identifies a record. Two green pipes can have different IDs. Two occupied slots can also point at one ID. Preserve both occurrences. Store the owner, display name, immutable plan ID, revision and last customer save order separately from part slots. Names can repeat across owners. Once renaming is possible, keep references on stable IDs and resolve the current name within the owner’s account. An authenticated owner scopes the lookup. Knowing someone’s name grants no access.

### The gesture that turns a drawing into a schema

Start with a folded plan occupying one drawer. Pull a component onto an empty pad on the **same database platform** to raise a second table building. A matching metal key stays in the cutout. Press the component back into the plan to embed its value. The gesture changes the layout for that field across all records of the same type. One move can affect a whole fleet. The ship on the customer’s ticket stays identical.

```text
Customer plan                   One possible layout inside the database

Rae / Moth  (#17)               Plans
├─ cone      C2                 17   Rae   Moth   C2   standard body   [E7]
├─ body      standard                                                   │
└─ engine    E7                 Engines                                 │
   ├─ tank   standard           E7   tank standard, nozzle reinforced ◀───┘
   ├─ nozzle reinforced              pipe purple, chamber A standard
   ├─ pipe   purple                  chamber B empty, valve empty
   └─ chamber A standard
```

C2 is the reinforced cone variant, copied here. In the linked layout, a request carrying just Moth’s identity first finds plan 17, then follows E7 for the pipe. A request for only the body can skip E7. A full replica needs the engine too. Both layouts return the same purple pipe. Show the extra lookup where it happens. A small response alone proves nothing about how much the disk read.

| Player layout | Relational representation | Document representation |
| --- | --- | --- |
| Everything in the plan | One wide row, including `engine_pipe` and nullable `valve` | Nested `engine` object with a pipe and an optional valve |
| Engine on its own shelf | `plans.engine_id` references `engines.id` | An engine ID resolves to a separate document |
| Mixed | Inline body and engine fields, `cone_id` points at a catalog row | Embed the body and engine, link the cone |

Offer a small optional inspection view for the same saved object. In the engine-on-a-shelf layout a table row might read `(17, Rae, Moth, C2, standard, E7)`. The document might read `{"id":17,"owner":"Rae","name":"Moth","cone":"C2","body":"standard","engineId":"E7"}`. In either case the mechanic still asks for Moth’s pipe. A raw E7 tag in the reply fails that order.

## Disassemble and assemble

[Try the five uploads](http://localhost:5173/preview/blueprint-library/disassemble) · [Inspect the catalog](../../app/src/lib/pallet/works/blueprint-catalog.ts)

**The socket fixes the shape. The customer supplies the values.** Fit a Disassemble module on Node.js and stamp the kind it accepts on its intake. Its named output sockets come from the shared catalog, even before the first order. The same engine has six possible positions whether the caller fills four, five or six.

```text
Rocket
├─ cone
├─ body (fuselage)
└─ engine ────────────────► Disassemble · Engine
                             ├─ tank         Standard
                             ├─ nozzle       Reinforced
                             ├─ pipe         Green × 2
                             ├─ chamber A    Standard
                             ├─ chamber B?   Reinforced
                             └─ valve?       Orange × 3
```

One pass opens **one level**. Opening a rocket yields three values. The engine leaves as an intact subtree. Route that output through another Disassemble module to expose the pipe. A leaf such as a pipe has a variant and no children. Here × 2 means two bands on a single pipe. The module never consumes the original saved drawing. Each printed copy can be opened again.

**Validate before releasing anything.** Check the incoming kind, required fields, child kinds and allowed variants through the entire tree. Reject unknown fields, explicit nulls and invalid variants. A missing optional field leaves a visible empty socket. Preserve each slot name and keep the order, owner, plan ID and revision with the work. Chamber A and chamber B may even have identical values. One must never overwrite the other. Match by slot within the same order and revision, regardless of arrival order.

**Optional means the customer can leave it out.** Once supplied, the desk must preserve it. A full replacement clears a previously occupied optional slot if the new plan omits it. A patch leaves unmentioned fields alone. A reply stencil can intentionally request only a pipe. Sending a partial reply and accepting a partial save have different consequences.

**Assemble** validates and rebuilds the same tree from its named slots. A round trip through storage must return the same values, occurrences and absences. Key fields can be stored separately. **Join** finds related records by matching fields. **Disassemble** exposes the values already inside a record. **Assemble** nests the retrieved values back into their named positions. An engine ID on a plan must be resolved before a module can open the engine.

### A bad delivery

Stop the incoming tray at the first failed fitting. Mark the exact path, expected kind and received kind. Keep the outgoing cable dark. Return a short rejection to the sender. A player should be able to point to the last place the data was good.

| Event | What to show | Consequence |
| --- | --- | --- |
| A body arrives on an engine save | “Expected engine, received body (fuselage).” | Wrong input. No parts released. No write. |
| A valve occupies the pipe slot | “engine.pipe expected pipe, received valve.” | Reject the whole input, even if the tank and nozzle were valid. |
| A correct rocket reaches an Engine module | “Wrong module. Expected engine, received rocket.” | The customer sent a valid plan. Repair the service route. |
| A twin engine reaches a table with no valve column | The valve stays visible in its socket. The missing column glows. | Valid input, inadequate storage mapping. Commit nothing and keep the previous revision readable. |
| A single engine arrives without a valve | Empty optional socket | A full replacement can succeed and preserve that absence. |

A **rejection** discards the invalid payload from the processing path and returns a reason. A **drop** loses a message. If the error reply itself gets lost, the customer can still time out. Never send a success receipt for either failure. In timed play, charge work already performed and any return trip. Charge no downstream write for a rejected request. A valid request sent to the wrong module is a service failure. A deliberate invalid-input check succeeds only if the service returns the expected rejection and preserves the prior data.

The strict catalog is a game choice. [JSON Schema object rules](https://json-schema.org/understanding-json-schema/reference/object) can require named properties and explicitly disallow unknown ones. In a technical view, [HTTP 422](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.21) is one possible reply for well-formed data that fails the public contract. A broken internal route is the service’s responsibility.

### Save experiment · Open the schematic

![The working twin engine has a green two-band pipe, two distinct chambers and an orange three-band relief valve.](art/disassemble.png)

Each trial begins at revision 1. Try **Single**, then **Twin** without changing the installation. Add only B, then **Read back**. The purple pipe in revision 1 shows the whole replacement was blocked. Fit Valve too. Revision 2 now contains the green pipe and both optional parts. Try **Fuselage** and **Wrong pipe**. Neither should release even one part. Finally choose **Full ship** and change the intake from Engine to Rocket. Its engine stays sealed.

The [shared validator](../../app/src/lib/game/resources/assembly.ts) also handles books with two covers made of the same paper and an optional insert. The [save operation](../../app/src/lib/pallet/works/assembly-save.ts) maps immediate slots to columns in one RowStore, commits at most one replacement and reads it back to rebuild the value. The preview uses fixed addresses, an installed cable and a single table. It exercises whole replacements and counts writes. Separate tables, chained modules, timed traffic, patches and satisfaction scoring belong to the larger design.

**Catalog check.** There are 2,160 complete engine configurations. Multiply two tanks, two nozzles, nine pipes, two choices for chamber A, three states for chamber B including empty and ten states for the valve including empty. Two cones and two bodies bring that to 8,640 rocket configurations. All 10,800 values survived disassembly, a full row replacement, a fresh read and reassembly with all columns available. Across the five uploads, two intake settings and four column combinations, nine saves succeeded and 31 rejections preserved the original record. This was an exhaustive design check outside the permanent test suite.

## One Postgres building per table

In the blueprint library, **one PostgreSQL building represents one logical table**. A copied plan needs only Plans. Splitting the engine out raises a second building called Engines. Fit a normal cable from Node.js to each building. Put both on the same database platform so players can see they still share a database. Splitting a table buys no extra CPU, replicas or disk lanes. A document store can use one collection per building with the same distinction between embedded and linked values.

A Join module sits on Node.js. Touch its first jaw, then the Plans building and the field carrying the reference. Touch its second jaw, then Engines and the field to match. Leave the two stamps visible on the buildings. With more than two tables, only the cabled tables are available as inputs. Removing a cable leaves the stamp in place and the route visibly broken. Moving a building keeps its identity and settings. Use the same sprites and physical cable sockets on phones.

```text
                  Node.js
          ┌───────────────────────┐
ticket ──►│ Find · Filter · Join  │──► stencil ──► reply
          └─────┬───────────┬─────┘
                │           │         two ordinary data cables
         ┌──────┴─────┐ ┌───┴────────┐
         │ Plans      │ │ Engines    │
         │ engine_id  │ │ id         │
         │ E7         │ │ E7         │
         └────────────┘ └────────────┘
         └──── one Postgres platform ┘
```

The two cables carry application requests. The Node.js Join first asks for the plan and can then use the returned E7 to request a matching engine. That second request costs a trip because the application issued it. In real [PostgreSQL joins](https://www.postgresql.org/docs/current/tutorial-join.html) one SQL statement can join multiple tables inside the database. A future database-side Join would spend its matching work there and return one result over the wire. The distinction is **where the work runs**. This floor convention applies to table design. The existing sharding boards depict separate hosts.

An ID tells the server what it can look up. It does no work on its own. Matching on owner is legal, and misleading when every pilot owns one engine. Let the server return every match. Rae owns two engines. If she asks for one, two matches are a visible error. Never pick the first silently. For an optional absent part, preserve the parent and its empty slot. A missing required engine cannot produce a complete rocket.

## Endpoints are reusable routes

**A customer brings a ticket with windows cut into it.** The verb is stamped on its edge. The address identifies the saved object. Open windows request fields. Place a ticket in the server’s intake to teach it a pattern. Leave the pilot, rocket name, IDs and colors loose so the next order can supply different values. Fitting the pattern once equips the service for future callers. The player never hand-sorts live requests.

Use a finite set of verbs, root types and slots from the catalog. A read carries the authenticated pilot, a locator and a set of requested paths. A write carries the customer’s data. A lookup for Rae’s Moth cannot smuggle E7 or a purple pipe into the server. A request for an independently saved engine by its own ID can start at Engines.

| What the pilot asks | Ticket | What the installed route has to do |
| --- | --- | --- |
| “Send my cone.” | Read Moth · cone | Find the owned plan and return one value. |
| “Send my engine.” | Read Moth · engine | Return the saved engine subtree, resolving any links. |
| “We already have a cone.” | Read Moth · body + engine | Reuse the same read path. Omit the cone. |
| “Print Moth here.” | Read Moth · all | Return one complete plan with every requested occurrence. |
| “Save this schematic.” | Save Moth · supplied plan | Validate, write embedded fields and any referenced records, commit, then acknowledge. |
| “Change just this pipe.” | Patch Moth · engine.pipe | Preserve the other fields. A private edit must leave other plans intact. |
| “Retire Moth.” | Delete Moth | Remove that owned plan, commit, then confirm. Verify by reading it and a surviving plan. |
| “What did I save last?” | List my plans · newest ten · name + engine | Scope, order and limit the roots before expanding each engine. |

**One read route can serve all seven nonempty selections of cone, body and engine.** In an optional technical view the engine-only order might read `GET /plans/Moth?fields=engine`. The player handles stencils on the deck. The application resolves them to typed operations. Keep the endpoint independent of the storage layout. A player can split a table without changing any pilot’s ticket.

- **Route** matches verb and root type. An optional slot test sends selected requests down a branch. Use visible first-match order and one fallback. An unwired request gets a visible failure. A matching rule can never choose the answer using expected results.
- **Find** uses the authenticated scope and locator. **Filter** tests a condition. A filter on the ticket can skip the Engines trip. A filter on returned rows can discard rows but cannot refund a lookup.
- **Join** matches the selected fields on the two inputs. **Project** passes only the open windows to the replicator. A raw key, extra field, missing value or repeated answer fails an exact ticket. See the distinction between [table expressions](https://www.postgresql.org/docs/current/queries-table-expressions.html) and [output columns](https://www.postgresql.org/docs/current/queries-select-lists.html).
- **Write, patch and delete** share the layout and access rules of the reader. Return a receipt only once the requested change is committed. A later read must prove it. Check the pilot’s actual delivery against [independent truth](user-system.md#who-knows-what).

An elegant early design can accept a request it has never seen. Add the body-and-engine ticket while keeping the old route, then let it succeed unchanged. The next challenge can be the cost of doing unnecessary work. This mirrors [excess fetching in real services](https://learn.microsoft.com/en-us/azure/architecture/antipatterns/extraneous-fetching/).

### Read experiment · One engine, please

[Play six tickets](http://localhost:5173/preview/blueprint-library/endpoints) · [Read the full shift](scripts/repair-desk.md)

![A single Node.js Join uses the fields stamped on Plans and Engines. The full-rocket ticket has three windows.](art/endpoint-join.png)

The preview fixes the two tables, cables and owner-scoped root key. Fit Join on Node.js. Tap each building’s field to change the match. Inspect order 1 with both fields set to owner. Two pipe colors reveal the extra engine. Compare order 4 with order 5. The same pilot wants the same ship, first the whole plan, then only the cone. Fit Filter and check which cable stays idle. An engine window shows its pipe as a recognizable detail. The check includes the tank, nozzle, pipe and chamber.

| Installed operations on the same six tickets | Exact replies | Table lookups | Join operations | Filter tests |
| --- | ---: | ---: | ---: | ---: |
| Plans alone | 3/6 | 6 | 0 | 0 |
| Match owner to owner on every read | 1/6 | 12 | 17 | 0 |
| Match engine_id to id on every read | 6/6 | 12 | 12 | 0 |
| Same ID match, first test the ticket | 6/6 | 9 | 6 | 6 |

The target is six exact replies in at most nine lookups. One table query costs one lookup even if it returns no rows. One Join probe costs one application operation, plus one for every match attached. Filter costs one operation per tested ticket. In the last two designs the total application work is the same. The filtered design saves three database calls. For an all-engine wave Filter would cost extra work and save no calls.

The [shared read operation](../../app/src/lib/game/resources/linked-read.ts) uses RowStore and the same equality pairing as [the earlier join bench](../../app/src/lib/pallet/works/join.ts). It keeps examined rows and storage work distinct from application work. A books-and-authors lookup exercises the same operation. The [shared application](../../app/src/lib/pallet/works/linked-values.ts) resolves slot selections and checks the returned values and row count. The [read study](../../app/src/routes/preview/blueprint-library/endpoints/study.ts) supplies data, projections and the six orders.

These are measured operation counts on a fixed snapshot. The experiment has no clock, latency estimate or CPU queue. In timed play, schedule real calls through the shared transport, reserve the installed CPU for the operations and charge storage work on the database platform. Route editing, moving fields between buildings and multi-table mutations remain design work. The [pipe preview](http://localhost:5173/preview/blueprint-library) already exercises single-value saves and reads.

## The promise on the receipt

Separate the meaning of an edit from the location of the data. Make **as saved** the default. Use a visible edition seal for an exact copy and a catalog symbol for an explicit request to follow live revisions.

- **Save** creates an owned plan or advances its revision. A replacement describes the full new plan, so omitting an old optional valve removes it. An explicit patch changes only named fields. A receipt follows commit. An edit to Rae’s private copy leaves Bo’s plan intact.
- **Read** asks for a plan, a part or specified fields. Return the requested values and preserve slot order. An intentionally empty socket returns an empty value. A missing plan returns “No such plan”. A broken required reference is an incomplete result. Never silently fill it with a default.
- **Revise a shared master** changes only designs that opted into live corrections. A live embedded copy needs real refresh work. A live key follows the current master. A frozen edition can use a copy or a reference to an immutable revision such as `E7@3`. Keep that revision while it is promised. Read from one consistent version for the basic single-store exercise.
- **Delete** removes the owner’s current plan from ordinary reads and lists. Keep other plans, shared parts and explicitly archived editions. Refuse deletion of a master with live dependents until they have been rebound. Verify the result by reading again.

A private edit and a fleet recall can look identical on a color swatch. Make the customer name the scope before the player chooses a layout. Never charge every copied field for a recall when the customer bought a frozen plan.

## The ten most recent rockets

Define “recent” as distinct current plans ordered by the last committed customer save. A catalog refresh and a read leave this order alone. A separate history request can list save events.

```text
Authenticated owner
    │
    ▼
Current plans for that owner ── newest save first ── take up to 10 roots
                                                         │
                              open only requested slots ◀─┘
                                         │
                       match linked IDs and revisions
                                         │
                    put each result back in its own slot
                                         ▼
                           one answer per plan, in order
```

Use a monotonic commit sequence to break same-time ties. If an owner saves plans 1 through 11 in sequence and resaves 1 twice, the page starts **1, 11, 10** and ends at **3**. Plan 2 still opens directly. A newer save by another pilot stays out. Limiting joined child rows could return fewer than ten ships. An empty optional valve must never remove a ship.

Suppose those ten plans share just two cone IDs. A batched lookup can fetch two distinct cones and attach them in ten places. Fetching once per ship repeats work. A projection excluding cones can skip them entirely. Make the saved layout and the read path two separate decisions. Stamp an owner and a clock on an index beside the existing drawer to order the library. Fit a tray with several wells to request a batch. A lookup returns each distinct key once per batch and the application restores each occurrence to its slot. Let the player see one cone ID light up on several tickets. Show rows examined, records written, round trips and response bytes separately in the receipt.

A scan is a fair win when it meets the promise. Charge maintenance for a new owner-and-time index.

## How the puzzle grows

Keep the pipe as a recognizable field throughout. Teach the first two decisions in short guided exercises. Continue with one installation per Campaign scenario. Keep tools stable within each scenario and rerun the last design against the next demand.

| Step | What the player inherits | New pressure and visible evidence |
| --- | --- | --- |
| Pipe tutorial | Working server, database and cables | A second owner, then a second rocket. Watch the same drawer get overwritten. |
| [Engine tutorial](#disassemble-and-assemble) | Proper keys, a Disassemble socket and four storage columns | Save a single and a twin. Reject bad deliveries and compare the last good revision. Distinguish empty slots from missing columns. |
| [Repair desk](scripts/repair-desk.md) | Owner keys and a working server | Serve partial and full reads, then keep the other ships intact through a private patch and deletion. |
| Fleet library | Working saves, links and printers | Serve the last ten plans, then previews alone, then a rush of edits. Compare scans, index upkeep and actual lookups. |
| Archive | Working fleet service | Keep a signed edition through a recall, a deletion and a restore. Compare the historic and current print side by side. |

[What happens after a save?](backend-mechanics.md) explores the next decisions on the same installation. Route unmatched orders, protect concurrent edits and keep a published notice consistent with its save. The two-terminal experiment uses the existing field database simulator.

## Evidence and implementation boundary

The existing [Six launch crews](http://localhost:5173/campaign?chapter=launch-crews) already demonstrates a useful reversal. These are measured examples from the current two-input recipes with the press on order. They illustrate **live** changes. They do not measure the proposed catalog.

| Change | Layout | Rows saved | Save | Last rocket | Customer result |
| --- | --- | ---: | ---: | ---: | --- |
| Shared nozzle | All copied | 9 | 71 ms | 176 ms | Save misses 15 ms |
| Same | Nozzle key | 1 | 15 ms | 232 ms | Both promises met |
| Tank and nozzle | Keep nozzle key | 6 | 50 ms | 232 ms | Save misses 36 ms |
| Same | Both part keys | 2 | 22 ms | 328 ms | Last launch misses 240 ms |
| Same | Engine key | 4 | 36 ms | 232 ms | Both promises met |

A whole engine can be the right boundary. Two individual keys saved faster, yet the launch crews waited for another read. These are fictional service times. Use them to design a prediction the player can test.

- **Shared engine** — [PacketLine](../../app/src/lib/game/resources/packet-line.ts), [RowStore](../../app/src/lib/game/resources/rows.ts) and the existing clock perform the preview’s actual saves and reads. [RecipeStore](../../app/src/lib/game/resources/recipe-store.ts) already handles fixed pairs, keys and live copy refresh. The library previews exercise named optional slots and projected reads. Extend shared resources for mutable membership, deletion and pinned revisions before relying on those capabilities. Reuse [row joins and ordered lookup](../../app/src/lib/game/resources/package-store.ts). A second workload can use documents, their authors and optional coauthors.
- **Application** — [Keyed values](../../app/src/lib/pallet/works/keyed-values.ts) maps selected fields to an address and checks delivered values. The same operation was checked with quantities by aisle and bin, including a missing bin and a saved quantity of zero. The full library will translate catalog slots to typed storage operations and compare returned plans with independent customer requests.
- **Scenario and presentation** — Provide records, tickets, permitted tools, demand and promises as data. Draw committed rows, actual lookups, waits, replacements and the first differing slot. Keep inspection optional. Fit the stamp on the server, use a sliding response stencil at the dock and let a shared edit light up only the rows that actually changed. No scenario or goal may change execution or prescribe a winning layout.

**Next design check.** Have a new player predict what the fourth order will print, then ask why fitting only the owner stamp fails on the seventh. Hand them two visually identical green pipes and ask which one a private edit should change. If they need to inspect a dashboard, improve the drawer and receipt first.

### Database references

[PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) explain composite uniqueness and foreign keys. [Joins](https://www.postgresql.org/docs/current/tutorial-join.html) and [ordered limits](https://www.postgresql.org/docs/current/queries-limit.html) inform the page example. MongoDB’s [data modeling guide](https://www.mongodb.com/docs/manual/data-modeling/best-practices/) and [lookup operation](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/) show why embedding and linking are separate from the database family.
