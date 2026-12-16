# The parts catalog · expanding catalog

Which parts belong to one kit and which belong to a supplier? Orbit used to sell only a cone and fins. Now it also sells nozzle and capsule sets and capsule and array sets. Each kit needs a shared fuel tank. Open the second order. Even a fast delivery is useless if the old fixed slots lost both requested parts.

A linked row holds the unusual parts separately. A wide row carries every possible slot. A flexible record carries only the occupied slots. Try all three on the same quiet orders. Then send twenty crews 34 ms apart. Each extra fetch occupies the storage lane for 24 ms and each slot costs 4 ms. Can nineteen complete kits reach their crews within 200 ms each?

A replacement tank turns a quick sale into a recall. Tank 1 fits 100 of 150 kits. Tank 2 fits the other 50. Only tank 1 changes. Its master and every matching embedded copy cost 3 ms each to change. Waiting until every copy is ready protects later crews. Starting the copies in the background can expose an older revision.

Compare kits 149 and 148. Which one should still have its original tank? If a stored copy and a fresh master both arrive, use the newest revision for the matching tag. Check confirmation time, pending rewrites and six deliveries. A live join can protect a read during the rewrite. What did the extra lookup buy on a row that was already current?

## Study notes

RowStore holds the model slots. Shared Trial reservations govern reads and edits. The application links by tank identity and checks each cloned kit against the independent order. The profile names three templates, two masters and two traffic rates. The repeating pattern of tank tags is 1, 2, 1. The update targets the first tag. The affected keys are known up front and the model charges for writes only. A sparse JSONB field and a flexible document share a fictional slot cost here. Database brand does not determine the winner. See [PostgreSQL joins](https://www.postgresql.org/docs/current/tutorial-join.html), [MongoDB on references and duplication](https://www.mongodb.com/docs/manual/data-modeling/best-practices/) and [the original catalog](product-catalog.md).

## Try a custom schema

Add a dedicated well for each type the factory should keep. Test the capsule order before the new solar array arrives. A missing well discards that piece. Even an unused well takes space on every wide row. Compare the row you built with a second table or a flexible field using the same demand.

The game charges four milliseconds per configured well on a fixed row, including empty wells. This isolates a width tradeoff. This workload leaves the physical storage of PostgreSQL null values out of scope. JSONB is the flexible example. The study does not benchmark database products.

## Extra shifts at the rocket press

Where should a shared part live? Six crews each want their own rocket. The press fits a tank to a nozzle, then adds a cone to the finished engine. One PostgreSQL database holds all the plans. Each socket in a plan can hold the piece itself or a tag with its key. A tag asks PostgreSQL for that row at build time. It still works inside a copied engine.

First a cone changes. Two plans use it. Watch one rocket before the change, then the line of six orders. Can the last crew leave in 180 ms? Try changing just one socket. Compare how many rows each crew needs and how many rows the change touches.

Next a nozzle changes. Both engine plans use it and each engine goes into three rockets. Saving the correction has to take just 15 ms. The crews will now wait 240 ms. Trace a copy from the nozzle through an engine to a rocket. Where could you stop the rewrite?

Finally the nozzle and one tank change together. Three crews use that tank. Saving both corrections gets 36 ms. Try your previous design again. If you need two ingredients together, what else could you share?

## Model and review notes

Reuse the two-input press, blueprint drawer, shared clock, reservations, packing slips and the optional campaign bench. The shared record store owns nested copies, key resolution and atomic rewrites. The application reads one requested plan, reserves the PostgreSQL lane and the two assembly strokes, then compares actual ingredient identities and revisions against the order. Profiles supply recipes, orders, corrections and limits. The known dependencies charge 7 ms per distinct changed row. A keyed row costs 16 ms, a press stroke costs 12 ms and a fiber hop costs 4 ms. All costs are fictional. A key inside a copied document is resolved by the application. A separate table can enforce a foreign key. Neither needs another server.

Every build reads a sample, waits for the transaction to finish and serves the same six crews together. The limits change grading only. Saving faster does not move the start of the rush. Keep delivery correctness separate from the choice of representation. Each shift adds pressure to the previous design while leaving the same four sockets available.
