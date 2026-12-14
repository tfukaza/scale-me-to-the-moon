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
| Two busy studios | One disk serves 3/8 on time. Split only writes and reads can miss. | Split both by shape, 8/8 |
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
