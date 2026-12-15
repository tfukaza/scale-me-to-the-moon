# Order fulfillment • Launch clearance

The two Celery workers have learned to share urgent work. Now ask what has to happen before a shipment can leave. Try each desk with its own shipment rules.

## One last cone

Orders 1 and 4 both want the only cone. Orders 2 and 3 have their own stock. A reservation takes three seconds. A shipment takes one. Send three complete boxes by 8 s and no empty boxes.

Let the two jobs race and inspect the first empty tray. Next put jobs for one order in sequence. Even a finished reservation can report an empty shelf. A successful reservation can release a dependent task, while a failed one can cancel it.

## Revised flight plan

Three crews independently update a capsule to revision 2. Each asks for a copy 250 ms later. Send three current copies by 8 s. A worker can clone revision 1 before a three-second edit finishes. Putting every job in one queue with one active key prevents that error, but how many crews catch the shuttle? A key shared by related tasks preserves their order while unrelated work overlaps.

## The interrupted pair

Four crews each need a tank reservation and a payment receipt. Both carry an order number. Watch crew 2 pay before Node.js restarts at 5 s and confirm stock after it restarts. Crew 3 sends those facts in the opposite order. Join both facts per order and send all four boxes by 11 s.

A single receipt can release a box early. A correct pair can still be lost if one receipt disappears with Node.js. Each PostgreSQL save takes 50 ms here. Follow what survives and what the client receives.

In **Receipts**, select the payment for order 2 and switch between **Order** and **Ledger**. Inspect the restart itself to see the full ledger before and after. At closing, **Held** means the package never left. Compare that snapshot with **Before restart**. Try accepting stock alone, then look at the actual **Delivery** for order 3. Can a late payment change what already shipped?

## Model notes

The three desks follow the [separate original boards](fulfillment.md). The profile supplies initial pieces, reservations, edits, receipts and restart. The application maps success, grouping and required receipt fields to Continuations, BrokerQueue and ConfirmationJoin. Shared bins move a finite piece on reservation or clone a saved version on read. The order check measures exact pieces in each shipment. The two receipts use a tank and a solar array as their physical stamps. Ordering per key is an application discipline. [Celery chains](https://docs.celeryq.dev/en/stable/userguide/canvas.html#chains) describe linked tasks.

## Playtest • 14 December

In a fresh 390 × 844 touch browser, the starter's fourth shipment lacked the cone. Waiting for reservation success sent three complete packages and canceled the fourth. The next desk returned capsule 3 at revision 1 until the order key tied its read to its update. Finally, the restart lost payment for #2 and stock for #3. Saving both receipt kinds in PostgreSQL shipped all four pairs.

In controlled replays, serializing reservations by order still shipped one empty box. Giving every edit a single global key returned current capsules but only two in time. Removing the restart made RAM sufficient. With durable receipts, requiring either single stamp sent three complete pairs and one partial pair. A damaged receipt with the correct field and the wrong order ID also failed.

The delivery promise distinguishes incomplete shipments from orders that never left. If the two halves are waiting in separate ledgers after the restart, inspect what survived on each held order.
