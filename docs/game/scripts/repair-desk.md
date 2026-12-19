# South Rim repair desk

[Blueprint library](../blueprint-library.md) · [Try the read experiment](http://localhost:5173/preview/blueprint-library/endpoints)

**Design draft.** The experiment covers reads on two prewired tables. The full shift below belongs to the proposed library progression. It has no Campaign save or unlock yet.

## Before the shift

[Open the schematic](http://localhost:5173/preview/blueprint-library/disassemble) is a short separate experiment. Rae already has a purple pipe on file. She sends an engine with two chambers, a green pipe and a relief valve. The engine fits the server. Does it fit the table? Read back the pipe after each attempt. A green pipe without the supplied valve would mean the server confirmed a save it could never reproduce.

Try the fuselage on the same intake. Where should this order stop? Compare it with a whole rocket arriving at the wrong module. The desk owes one caller a clear rejection and the other a working route.

## First day at South Rim

Rae uploads Moth’s schematic and takes the shuttle to the next port. Bo saves another rocket called Moth. Both pilots will be back for a replacement cone. The replicator in each port can print whatever the desk sends back. How can it tell which design belongs to Rae?

You already know how to stamp a drawer with a pilot and a ship name. Try that on the Plans building. When Rae asks for her cone, watch what travels back. A full ship won’t fit on the repair ticket. The open window on her ticket tells the desk which part to send. Both pilots expect a receipt after saving and their own cone when they return.

## What does the key open?

Rae saves Kite too. The engine desk wants Moth’s engine. You can keep a copy inside each plan, or give engines their own Postgres building. Try the second layout. Moth’s plan now carries the tag E7 where the engine used to be. At the replicator a tag is useless.

Fit a Join on the server. A join takes a field from each table and matches rows with equal values. Before hitting Run, point to the engine you think will come back if you match the pilot’s name on both buildings. Bo owns one engine. Rae owns two. What comes out on each tray?

One option keeps those two cables busy and stores each engine once. Another stores the whole engine in each plan and trades extra copies for a shorter read. Can both return the right engine?

## Different windows on the same plan

The transfer dock already has the cone. It needs a body and an engine. At the next gate Rae wants the whole ship. Back at the repair desk someone still needs only a cone.

The six waiting tickets have room for nine table lookups between them. Every ticket must come back exactly right. Keep the earlier owners and engine links working. Watch the Engines cable on a cone order. Which tickets could get an answer if that cable went quiet?

## Change one pipe

Rae and a second crew now use the same published engine design. Rae asks for a green pipe on Moth alone. The other crew still expects purple. Both owners have receipts. Reprint both engines, then print the whole of Moth. Did anything besides that one pipe change?

A private copy can change in place. If the two ships share an engine record, give the edited ship its own edition and move only that ship’s key. Compare the writes each design needs before the desk can safely say “Saved.”

## Retire Moth

Rae retires Moth. Bo hasn’t retired his. The gate asks for each ship again, and the repair shop asks for the remaining shared engine. Which records can the desk safely remove? A truthful “No such plan” is exactly what Rae wants. Bo still wants a rocket.

Keep every working route on the floor for the next shift. Explain which window on a ticket sends you to another table, and which edit makes an extra copy worth its space.

## Author notes

The decision is how to place data and reuse one request path. Start with an installed server, Plans, ownership stamps and the existing cables. Offer the same table, field, module and routing tools throughout. Carry the installation forward. Start each measurement from the declared saves and repeat earlier checks. Keep the nine-lookup limit on the six-read wave only. Edits and deletes receive separate read-back checks.

| Follow-up | Replay the prior design | What to inspect |
| --- | --- | --- |
| Upload and return | A name alone collides across pilots. A scoped key keeps both. | Receipt follows commit. Only the requested cone comes back. |
| Engine | A bare link carries no engine fields. Matching by owner can produce two engines for one slot. An embedded copy can still pass. | Hold the two matches at the server. Count each lookup and attachment. |
| Mixed tickets | Always resolving the link can answer all six and still exceed the lookup budget. A projection before the extra lookup saves trips. | Watch a cone order and a full order on the same wiring. |
| Private patch | Editing a shared record changes another crew’s result. Copying on edit and independent embedded values both preserve it. | Inspect the old and new IDs and check untouched slots. |
| Delete | Deleting by display name can remove Bo’s ship. Deleting a still-used engine leaves a dangling key. | Replay both pilots’ requests after the receipt. |

Only the fixed read experiment has a work budget so far. Before promotion, measure the write paths, check that the copied layout pays actual storage and refresh costs, and replay both layouts through every change. Preserve an early win. If embedding wins on every measure, try the live correction workload in the [design spec](../blueprint-library.md#the-promise-on-the-receipt) before adding another goal.

The sequence draws on the progression from uploads to retrieval and deletion in a [photo sharing design interview](https://interviewing.io/mocks/faang-system-design-photo-sharing-service). The records are tiny fictional schematics, so large-file transfer is a separate exercise.
