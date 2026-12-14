# The parts catalog · expanding catalog

Which parts belong to one kit and which belong to a supplier? Orbit used to sell only a cone and fins. Now it also sells nozzle and capsule sets and capsule and array sets. Each kit needs a shared fuel tank. Open the second order. Even a fast delivery is useless if the old fixed slots lost both requested parts.

A linked row holds the unusual parts separately. A wide row carries every possible slot. A flexible record carries only the occupied slots. Try all three on the same quiet orders. Then send twenty crews 34 ms apart. Each extra fetch occupies the storage lane for 24 ms and each slot costs 4 ms. Can nineteen complete kits reach their crews within 200 ms each?

A replacement tank turns a quick sale into a recall. The same tank fits 100 kits. Its master and every embedded copy cost 3 ms each to change. Waiting until every copy is ready protects later crews. Starting the copies in the background can expose an older revision. Decide where to pick up the current tank and check both confirmation time and six delivered revisions.

## Study notes

RowStore holds the model slots. Shared Trial reservations govern reads and edits. The application links by tank identity and checks each cloned kit against the independent order. The profile names three templates, one master and two traffic rates. A sparse JSONB field and a flexible document share a fictional slot cost here. Database brand does not determine the winner. See [MongoDB on references and duplication](https://www.mongodb.com/docs/manual/data-modeling/best-practices/) and [the original catalog](product-catalog.md).

## Try a custom schema

Add a dedicated well for each type the factory should keep. Test the capsule order before the new solar array arrives. A missing well discards that piece. Even an unused well takes space on every wide row. Compare the row you built with a second table or a flexible field using the same demand.

The game charges four milliseconds per configured well on a fixed row, including empty wells. This isolates a width tradeoff. This workload leaves the physical storage of PostgreSQL null values out of scope. JSONB is the flexible example. The study does not benchmark database products.
