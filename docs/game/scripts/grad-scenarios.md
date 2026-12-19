# New Grad · five design interviews in the rocket workshop

Each interview starts on a working installation. A new order changes one promise or traffic pattern. Keep the same controls for the whole interview and carry the player's last design forward. An attempt reruns that goal's data from the beginning. The saved build travels between goals, while rows and in-flight work belong to the current measurement.

## Rae’s kit service

Can the morning crew get the kit Rae saved? Open the Node.js roof at counter A. A loaded tray brings a new nozzle to replace the fins. Two empty pickup tickets follow. SQLite is fitted. Return a receipt and two copies of the new kit within 80 ms each without renting a server.

Watch which lane the Filter sends each tray down. The loaded tray reaches Call and comes back with a receipt. The empty tickets go straight to Reply. An address alone cannot make a copy. Which trips need a storage visit? Try changing one exit, bypassing the Filter or giving the second lane its own Call. Keep any layout that works.

A second Node.js platform opens behind a load balancer. Both platforms run the same program and start with the same fins. Switch between the roof and the service floor to follow one request through both layers. The load balancer takes turns: the first platform saves Rae’s nozzle and the second handles her pickup 90 ms later. The separate files began alike, but whose copy received the change? Get both trips right within 70 ms each for 11 credits. A shared server lets both hosts see one record. A trip to that server adds two fiber hops.

Now twelve crews arrive 15 ms apart after the same handoff. Two app hosts cost eight credits together and each database lane costs three. Serve all fourteen trips within 90 ms each for fourteen credits. Compare a busy drive with a second lane. A second lane can start another query while the first finishes.

The launch bell brings twenty crews at once after Rae’s handoff. All 22 trips have 350 ms each, still for fourteen credits. PgBouncer can hold work outside the database. Too many active connections slow these drives, while too few can leave a lane idle. Compare a query's own time with the wait before it starts. Which design keeps the last tray inside the limit without losing the nozzle?

The workshop models a [local SQLite file](https://www.sqlite.org/whentouse.html) per host and a [PostgreSQL server](https://www.postgresql.org/docs/current/tutorial-arch.html) reachable by both. The equipment prices, lane costs and timings are game parameters.

## The blueprint depot

How much of the cone catalog has to travel to Node.js? Sol sends the depot a complete engine drawing. She needs the three newest cones that fit its Standard tank. Twelve cones are filed. Four fit. She has 60 ms.

On the roof, the SQL machine has two slots. Tap it and try dragging the tank onto it. The machine takes the tank type from each drawing. With both slots empty, all twelve cones come back, one package on the wire for each row. Reply checks every package and packs the newest three compatible plans. Watch the last crate reach the end. Will asking for the first three in the catalog work if one fits the wrong tank?

The catalog grows to sixty plans. Three pilots ask for five cones apiece, 25 ms apart. Each needs the newest five for a different tank within 65 ms. A short return belt can still leave a pilot waiting while PostgreSQL checks the shelves. Compare how many rows the store examines with how many packages it sends. The depot can keep one ordered index.

There is a recall. Refit four plans and confirm each edit within 70 ms. Sol checks the five newest matches at 100 ms. She can now wait 120 ms for the list, but it must include the replacements. Every new index entry has to be filed before the matching save can return. What does the faster search cost the people editing the catalog?

At launch the same four edits have 100 ms to finish. Sol now wants the three newest cones that fit **both** the Standard tank and the Reinforced nozzle. Her search at 100 ms has 65 ms. Reply checks both parts. Will you have PostgreSQL test both parts before taking three matches, or bring back a few extra candidates for Reply to check?

For the next flight Sol switches to a Standard nozzle and orders five plans. The tank, the refits and the deadlines stay the same. Can a five-car train still arrive late? Try moving just the index and watch the time before the first car comes up.

### Depot author notes

Fit zero, one or two equality keys on SQL. Each key reads a field from the incoming drawing. Set a limit and choose one optional ordered index on the table. Let a build that anticipated the last order keep winning. To demonstrate the difference, replay the same two keys with the other index. Reuse the shared assembly catalog, row store, FIFO reservations, conveyor locks and ordered delivery inspection. A smaller [ordered result set](https://www.postgresql.org/docs/current/queries-limit.html) can cut [transfer and materialization work](https://learn.microsoft.com/en-us/ef/core/performance/efficient-querying). A [matching ordered index](https://www.postgresql.org/docs/current/indexes-ordering.html) can also avoid inspecting most rows. One package per returned record, a fixed transfer slot per package, and the particular storage times are gameplay assumptions. Real protocols may batch rows.

## Six launch crews

Can one nozzle change six rockets without keeping six crews waiting? A crew sends an order number. Call brings the drawing back from the catalog. Each reference brings another row on the same return train. Pack closes its jaws once it has the parts for this order. The crew wants a rocket. A stack of loose plans will not fly.

Two engines share one nozzle. Each has its own tank and goes into three rockets. A copy travels with the parent row. A key leaves the part on its own shelf. The distinction matters when the launch team replaces a cone shared by two rockets. Follow one cone from the edit to the first complete delivery.

Now replace the nozzle. The mechanic needs confirmation quickly. A copy in every plan makes for a short train on the way back, but where does the mechanic have to write? The crews have offered a longer launch window.

One tank also changes. Compare sharing both parts separately with sharing their parent engine. A key can spare the writer work even while slowing the last reader.

Two repair crews order the engines themselves ahead of the rockets. They need them quickly. The shop can build on demand or do some of that work before confirming an edit. Follow the engine through both paths.

A rush order arrives while the tank change is still in flight. Saving a finished engine takes time before the writer can take the disk. Which revision gets into the first spare? In the last round the team gives the editor a longer head start, changes both engines and recalls every cone. Two repair crews still want express service. Can three cone revisions spare six rocket rewrites? Every order still needs the new parts.

### Launch author notes

Keep the shipped recipe store, its atomic edit and independent delivery checks. One table holds different kinds of record. Each load is one resolved row, with lookups charged to the disk. This is a read of a group of stored records by key. No second table is needed. Pack collects the measured rows of one Call and spends processor time on the remaining recipe strokes. The network rates, assembly times and press are game assumptions. See [embedding and references](https://www.mongodb.com/docs/manual/data-modeling/concepts/embedding-vs-references/).

## The museum’s launch tickets

[Read the current script and playtest notes](museum-tickets.md).

## Launch replays

[Read the current script and playtest notes](launch-replays.md).

## Author notes and evidence

The five positions reuse PacketLine, record inserts and queries, RecipeStore, and the existing broker, worker and asset operations. The application profiles translate controls and emit real inspection evidence. New scenario data supplies timing, parts, installed equipment and checks. No new machine, clock or score keyed to a reference build is required. Timings, charges and penalties are specific to these fictional installations. The first service reserves one disk lane for local storage when the rental is released. A second app host appears on the same foundation when the morning shift begins.

Interview inspiration comes from the traffic and follow-up questions in [Hello Interview’s short-link exercise](https://www.hellointerview.com/learn/system-design/problem-breakdowns/bitly) and [video service exercise](https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube). The progression narrows each system to decisions that can be measured on one board.

- [SQLite deployment guidance](https://www.sqlite.org/whentouse.html) explains local files and network access. These hosts have independent files. [PgBouncer configuration](https://www.pgbouncer.org/config.html) documents limits on server connections. The simulated slowdown under contention is a property of this database model.
- [PostgreSQL indexes](https://www.postgresql.org/docs/current/indexes-intro.html) discusses maintenance work. [Data modeling guidance](https://www.mongodb.com/docs/manual/data-modeling/best-practices/) compares embedded and referenced data. The game applies those layout ideas to a single store. The background copy policy is application work.
- [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control) describes using a different URL for changed content. In this workshop an ordinary printed address always points to the original address, while collectors can retain explicit version tickets.
- [MediaConvert job priority](https://docs.aws.amazon.com/mediaconvert/latest/ug/setting-the-priority-of-a-job.html) illustrates non-preemptive pickup. The workshop models this decision using its existing RabbitMQ and FFmpeg installation.
