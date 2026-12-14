# Pallet Yard • playtest notes

[Play the six levels](http://127.0.0.1:5197/preview/pallet-yard) · [Design study](backend-construction-study.md)

Run `npm run dev -- --host 127.0.0.1 --port 5197 --strictPort` from the study worktree's app directory. Progress in this experiment lasts for the page session. Open a level directly with `?level=3` or use the numbered tabs. Try Finish on the initial arrangement, inspect a missed ticket, then change the floor and rerun. Drag a sorter sign onto a pad or click to flip it.

## What changed after playing

The first pass made the solution too easy to guess from policy names. Dispatch now gives you three pickup positions. Each picks a class when both queues have work. Players can watch the wheel skip contention when a row empties. Exhausting the eight settings found one winning sequence. The ordering matters because a late urgent tray and a starved regular tray both cost a delivery.

The second pass addressed a different problem. A successful cache purge looked like a general solution. Encore moves the next visit beyond the copy delay and tightens the first visitor's deadline. It also adds a cold object. Repeating the previous solution loses three tickets. Splitting the objects alone still loses two. Now the player has a reason to ask when the data should move.

The third pass separated local handling from transport. Keep the main game's orthographic fiber art, matching deck axes, sockets and pulse path. The fixed pads let us prewire routes. The general router could take the bridge outside a phone viewport. Every network hop costs 4 simulated ms independent of length. Only light travels between buildings. RabbitMQ's physical rollers operate inside its own pickup station. Packages show state at either end. A read returns a copy and leaves the original on its shelf.

## Evidence from the same kit

| Level | Plausible failure | Repaired run |
|---|---|---|
| First delivery | Read a different shelf and the tray returns empty | Store and collect at the same warehouse, 3/3 |
| Two busy studios | One disk serves 2/8 on time. Ticket 8 spills at 420 ms. Split only writes and reads can miss. | Split both by shape, 8/8 |
| The morning edition | Editor gets an old edition in 184 ms after the write acknowledgment | Editor reads primary in the same 184 ms, public reads replica, 8/8 |
| Festival poster | A cached poster survives an update | Purge, accept a 272 ms fetch, then serve 136 ms hits, 9/9 |
| Dispatch desk | Always serving rush starves regular work | Rush, rush, regular when contested, 8/8 |
| Encore | Purge and route both public shapes to the edge, 6/9 | Copy in the quiet interval, send cold and editor reads to primary, 9/9 |

These are agent playtests and reproducible simulation checks. They establish that the choices matter. Human enjoyment and interview transfer remain open. Ask a player to predict which shelf will hold the old edition before opening the ticket. If they can solve by cycling signs without that prediction, improve the visible cause of the miss.

## Scope

The shared engine owns time, broker contention, cache operations and row storage. The yard application interprets the tray, chooses its destination and orchestrates service and replies. Level data supplies orders, initial state, deadlines and offers. The experimental floor has fixed pads and a fixed route graph. It does not replace the campaign. Retry identity and fanout are tested in the earlier worker experiment. The next test is whether a repeated receipt can be distinguished from two genuine orders by sight alone.

## Browser replay

The browser run tried the starter and a repaired arrangement in each of the six levels. All 45 individual ticket reports matched across 1280 × 910 at DPR 1.25 and 390 × 844 at DPR 2.625. Pausing and resizing preserved the score. The fiber test checks four routes on 52 deck sizes for bounds and the same 24 by 14 projection as the campaign.

[Replica on desktop](construction-images/yard-replica.png) · [Dispatch on phone](construction-images/yard-dispatch-phone.png)

## Physical modules and art direction • 14 December

We replaced the suspended slot diagram, storage strip and freestanding priority rack with orthographic castings. The dock lifts a tagged pallet down its right mast. The top and bottom queue decks share a RabbitMQ head. The database and CDN have a stepped footprint with a working table, buffer and an optional side chamber. A slot with a request slip is different from a stored carton. The red double stripe marks the newer version.

| Assembly | Visible action | Source of motion |
|---|---|---|
| Crane and freight lift | A pallet moves down the gantry to the terminal and returns to its original socket | Dock handling, reply collection and completion |
| Node.js | A 24-pose carousel carries the routed work around its spindle | Dispatch to fiber send |
| RabbitMQ | Two roller gates and one pneumatic head. The orange upper lens or teal lower lens flashes at pickup | QueueLine snapshots for each class, using the same broker decision |
| PostgreSQL | A hydraulic table lifts the tray as the elephant files a carton or retrieves a copy | Active read/write service interval |
| Read replica | The secondary elephant serves reads. A copy press closes over an updated record and the receiving jaws seat it after the network hop | Asynchronous stage, send and apply |
| CDN | The orange cloud cover lifts on access. Side jaws cycle on a miss and refill. A copper purge module closes as the old record is cleared | Cache service, fetch, fill and invalidation |

One reviewer found that a full-sized crate spilling implied loss of stored data. Waiting packets now carry small paper slips. Another spotted a red square floating above the dropped job and a pallet hanging off the gantry. A lamp now mounts directly to the receiving bay. A lift shoe supports the tray above the jack. The independent reviewer also reproduced a one-pixel phase shift on a 390 × 844 phone at DPR 2.625. Aligning both native spans gave a 483 × 567 canvas with a 966 × 1134 physical image and preserved paired pixels during motion and pause.

In Two busy studios we tightened the second burst. At 419 ms jobs 6 and 7 occupy both waiting places. The receiver rejects job 8 at 420 ms before storage service. The dock retains a cross and the ticket retains the timestamp. In a simulator-only comparison with a third waiting slot, the same job succeeds too late. Both single-disk arrangements deliver 2/8 on time. Splitting ownership by shape delivers 8/8. The newsroom also uses the bounded receiver. A zero-buffer test rejects a concurrent update without changing the record.

Run `node bake-pallet.mjs` and `node bake-pallet-frames.mjs` in `tools/art/lunar` to rebuild the experimental sheets. Verify the cargo bake with `node bake-pallet.mjs --verify`. Keep the workshop dependencies offline from the client. New modules can extend beyond the standard foundation. Give each one a mounting face, a payload path and a distinct action driven by actual service.

The periodic art review is separate from the gameplay and teaching reviews. Inspect both still and moving frames at normal zoom. Check that a player can identify which part just worked and why. Look for detached hardware, occluded sockets, mistaken data loss and grid drift. Check the same run again after a fix.

[Overflow during the burst](construction-images/yard-overflow.png) · [Queue tower](construction-images/yard-dispatch-phone.png) · [Replica copy chamber](construction-images/yard-replica.png)

A follow-up found the falling slip could obscure the alarm. The final storage casting moves the lamp onto the front post. A browser trace of sprite draws saw all 24 carousel poses plus the base, all five table and chamber positions and eleven sorter frames during the sampled playthrough. The two viewport runs returned identical reports for all 45 tickets.
