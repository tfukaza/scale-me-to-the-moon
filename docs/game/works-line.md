# Pallet Works · background work and projections

These are isolated physical adaptations of the existing chapter scripts. The scripts remain the baseline. [New Grad audit](construction-grad.md) and [Junior audit](construction-junior.md) name the consequences a transfer must keep.

## Plan and ownership

- **Simulation** keeps the existing Engine and its ordered events. BrokerQueue, WorkDispatcher and WorkerSlots already handle contested pickups, group exclusion, retry limits, queue sharing and non-preemption. ConfirmationJoin and Continuations handle barriers and restart. FeedProjection, Reservations and the shared cache functions already support ranked lists, serialized reads and stale author copies. uploadService owns byte staging, worker slots, status records and requests. No second time source or special station.
- **Application** fits socket positions to those resources. A timed offer can start work, release a continuation, record facts, publish a file, deliver credit, or populate a reader's list. Marks come from the operation that ran. Independent fan-out filters can leave holes or overlap. The upload line reads measured jobs directly. No legacy campaign score or solution key enters the application.
- **Cards** supply data, faults, sockets and targets. Test fixtures alone contain example passing positions. Retain workflow changes across the three separate fulfillment desks as in the original scripts. Give the other chapters stable controls. Pin positions have meaning independently of localized names.

## Script and transfer checks

- [Dispatch](scripts/dispatch.md) · Lina's urgent label waits behind eight routine scans. Let two workers run unchanged. Observe both trucks when every contested pickup favors the same line. A three-pin wheel lets the player build a weighted sequence. The idle line never burns a turn.
- [Fulfillment](scripts/fulfillment.md) · A van can leave before the last backpack is reserved. Release a shipment only on a successful reservation. Then a separate label request can overtake Lina's address edit. Tie only related jobs together, or independent orders miss the van. Finally, payment and stock arrive in either order. Remember both by order through an app restart. Expose lost and recovered joins.
- [Reading list](scripts/reading-list.md) · Jo follows eight authors. Who pays for a list when only Jo visits? Then eight visitors arrive together. Compare list writes, read delays and the actual returned IDs.
- [Premiere](scripts/premiere.md) · A long HD job can block a one-second preview. Buy slots under a lease and decide the next pickup. When public fiber drops, distinguish the third film that never entered from two accepted films that finish but cannot reach private storage.
- [Render farm](scripts/render-farm.md) · A six-second final cannot give its slot back early. Reserve preview capacity, try lending idle slots at the late review, then move that same burst into the long renders. Measure lease, preview waits and final completions together.
- [Upload intake](scripts/upload-intake.md) · Artists need a usable ID before the preview finishes. Four judges per art file then make polling compete with uploads. Finally a partial video disconnects. Track real byte peaks, staged remains and false acceptance separately.
- [Lost acknowledgement](scripts/receipts.md) · Maya's two orders need one credit each. A crash before insert loses an early ACK, one after insert repeats a credit without a unique purchase key. Quarantine malformed jobs. In the outage, count retries before and after the shard returns.
- [Celebrity](scripts/celebrity.md) · Jo reads a local desk and a publisher with 256 followers. Filling every list makes a quiet night expensive. At landing, visits now compete on one read lane. Prepare only affordable copies and fetch the rest. Test missed authors, repeated IDs and an old cached column.

## Scope limits to check

Use synthetic, deterministic batches and simulated milliseconds. These are teaching workloads, not product guarantees. The line groups slots into factory pads and fixes routine cables. It should preserve measured failure modes rather than exact network traces. The busiest lanes can aggregate delivery marks for readability while scoring every job. The miniature has no general wiring editor and does not claim parity in tutorial text, actor identities, help screens, campaign saves or asset variants. Validate every starter, passing witness, renamed labels, target independence, and adverse alternatives before counting a goal.

## Measured transfer

All 18 starters failed and the corresponding examples passed on seeds 7143 and 4919. The schedules are fixed, so there is no intentional seed variation. The [line tests](../../app/src/lib/pallet/works/__tests__/line.test.ts) also replace the labels, change only grading thresholds and check event order and pad references. A local sweep of legal socket positions found at least one passing and failing combination per goal, before the more detailed fan-out animation was added.

| Comparison | Observed result |
| --- | --- |
| Dispatch | 18 jobs either way. Strict urgent gives 10 urgent and 2 routine on time. Weighted turns give 7 and 5. |
| Fulfillment | The starter sends three premature shipments and one sold-out shipment. Serializing by order still sends the sold-out one. Three labels use stale addresses under job keys. Restart drops shipments from four to two with RAM. |
| Reading list | Quiet preparation spends 48 writes. At breakfast the on-demand burst serves 25% on time. Preparation gives 100% with 330 ms worst copy delay. |
| Premiere | Two previews become eight on time. Wiring only one of two producing encoders publishes one file. A single two-slot machine with an output also works. |
| Render farm | The starting preview rates are 83.3%, 50% and 61.1%. Each can reach 100%. The earlier review needs $35/hr instead of the $29/hr lending design. |
| Upload | The four late IDs turn into four working tickets. Eight jobs become visible to all judges. Streaming reduces peak RAM from 34 to 8 MiB but leaves 6 MiB after disconnect unless cleaned. |
| Receipts | Five settled once becomes six. Swapping only the unique order key for an unrestricted insert gives one duplicate. A short attempt budget loses one good job during the outage. |
| Celebrity | Preparing for every follower leaves 239 pending updates in the quiet run. The mixed burst reaches 100% timely with 32 writes. A stale shared author copy fails, while invalidating it passes. |

The queue line bundles pickup transport into the stated job duration. The farm spreads each second's burst evenly and treats each leased slot as one unit. The API has fixed capacity and two Celery slots. In the upload replay the first dashboard supplies status transitions, the slowest supplies the last-observer mark and every dashboard contributes to the checks. The feed uses the shared service's native clock and readership. The crane observes every reply and compares its keys at the actual delivery time. The floor follows both ends of each marked handoff. It shows the first 16 readers in full, then one in sixteen further followers. A 16-reader batch fills at 204 ms, starts draining at 210 ms and empties by 510 ms. The first worker receives its box at 214 ms. The last write finishes at 530 ms. The dispatcher starts with all turns for routine jobs, equivalent to FIFO for this particular arrival order. Fulfillment keeps separate desks, including the one-key label desk, to match the original tasks. A design question for later playtests is whether to carry these choices across a combined order stream.

## Returned pages

A fast reply with a missing entry currently looks like a lost request. Can a player diagnose that difference directly at the customer crane? Reuse the lookup, list merge, worker pickup, cache and history range operations. The shared service should expose a read-only record of the actual source rows and returned IDs per request. The existing measurement and engine clock retain ownership of timing and scoring. A common packing slip compares the expected keys with those received. The application chooses which keys correspond to publication IDs or daily events and explains missing entries. The floor should seat the matched cartons, keep a visible recess for each missing one and stamp a late delivery separately. The scenarios continue to supply traffic and targets. For a harder transfer, try a desk growing from 16 to 32 subscribers and a crowd of seven returning readers on the same board.

[Playtest results and the extra shift](pallet-playtests.md#the-receiving-crane--14-december) · [Watch late, partial and complete returns](recordings/returns.mp4)

## Fitting parts to an order

Can we describe the newsletter, a prepacked box and a two-input join using the same stock operations? Keep the Engine, broker, worker slots, FIFO service lanes, cache and RowStore. Reuse the receiving crane and four-millisecond fiber. At the resource layer, write versions by event or by slot. Reject a revision older than the stored version. Clone by reading a snapshot. Filter destinations independently of requested sources. Combine by key, or join two inputs by the equality of their selected stamps. At the application layer, compile the installed shape filters and matching jigs into these operations. At the scenario layer, supply the part inventory, revisions, orders, blueprint and independent expected pairs. At the visual layer show the requested silhouettes and fitted parts. No machine should see a curriculum ID or the word rocket.

## Before extending the press

Can one well per possible pair and a second independent mark teach why a single matching field is insufficient? Keep the original two-part order and introduce a spare nozzle. Have one tank share the nozzle's connector and another share its stripe count. Position must disagree on both wanted pairs, so activating every comparison loses them. The shared equality join still returns every match. The application builds keys from active marks, schedules comparisons after all inputs arrive and reserves the existing press for each admitted pair. The order lists the exact required identities independently. Show the two input marks together on a paused comparison. Try the same tuple keys with unrelated records. Check the earlier 88 fixed measurements, every press setting and both viewing sizes.

[The spare nozzle results](rocket-kits.md#a-spare-that-fits-twice) show why the order names the parts instead of the method. Both one-mark joins return three rows with exactly one surplus row. It takes inspecting the two pieces to see that the identity of the mistaken tank changed.
