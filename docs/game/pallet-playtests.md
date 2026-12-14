# Pallet Yard • playtest notes

[Play the six levels](http://127.0.0.1:5197/preview/pallet-yard) · [Design study](backend-construction-study.md)

Run `npm run dev -- --host 127.0.0.1 --port 5197 --strictPort` from the study worktree's app directory. Progress in this experiment lasts for the page session. Open a level directly with `?level=3` or use the numbered tabs. Try Finish on the initial arrangement, inspect a missed ticket, then change the floor and rerun. Drag a sorter sign onto a pad or click to flip it.

## Watch the machines

[36-second close-up reel](recordings/machines.mp4) · [All six levels at normal speed](recordings/playthrough.mp4)

The close-ups sample the same renderer and simulation as the game. Labels give the playback speed and simulated time. The opening comparison aligns the write with a later read. Other comparisons use the same simulated time in both views. The full playthrough includes the controls, a failed run, and spoilers for all six puzzles.

| Reel time | What to watch |
|---|---|
| 0–5 s | PostgreSQL lifts a full pallet on the left and an empty one on the right. The stored carton stays put on a read. |
| 5–11 s | RabbitMQ picks from the upper and lower rows. Watch which shelf the warehouse accesses next. |
| 11–15 s | The crane lowers a write. Node.js raises the A contact before the pulse. |
| 15–20 s | One receiver drops the eighth request. Two warehouses keep the same two shapes on separate disks. |
| 20–25 s | Compare the red seals. The replica gets the correction at 366 simulated ms. |
| 25–31 s | The CDN purges the old edition, fetches a replacement, then serves a local hit. |
| 31–36 s | The copy arrives before the visitor. The nearby shelf already holds the new edition. |

## Which deck gets a turn? • 14 December

[Play Dispatch desk](http://127.0.0.1:5197/preview/pallet-yard?level=5) · [Watch the 17-second comparison](recordings/dispatch.mp4) · [Before on phone](construction-images/yard-dispatch-phone.png) · [After on desktop](construction-images/yard-dispatch-step.png)

**Hypothesis.** Players can learn how weighted dispatch prevents starvation by changing one pin while watching the same pair of parcels compete.

Previously a gold outline outlived the pickup it represented. At 247 ms it still marked the second rush pin although the next contested pickup would use the third pin. A player reviewing a late regular job landed at 518 ms, looking at a completely healthy database. Its own eventual dispatch had used no pin at all.

**Try it.** Set all three turns to rush. Finish, select ticket 2 and choose **Show missed turn**. At 268 ms, the white lamp shows the upper gate took rush ticket 7. The brass clips on ticket 2 stay downstairs. Flip the third pin. The game replays the workload from the beginning and stops at the same time, with the lower gate taking ticket 2. Use Undo to switch back. Finish to check all eight promises.

| Pins in order | Third contested pickup at 261 ms | Ticket 2 queue wait | Ticket 2 elapsed / allowed | On time |
|---|---|---|---|---|
| Rush, rush, rush | Rush 7 | 365 ms | 549 / 415 ms | 7/8 |
| Rush, rush, regular | Regular 2 | 215 ms | 399 / 415 ms | 8/8 |

Tap RabbitMQ or **Step** for one pickup. At 36 ms only regular work has arrived, so the lower lamp lights and the drum holds. Both lines have work at 111, 186 and 261 ms. The three-pin drum advances once per contest. The inspection pose is 7 ms after the decision, with the pin still engaged. At the third stop, ticket 2 has waited 222 ms on the left and left the queue after 215 ms on the right. Both designs have the same disk, 75 ms pickup interval and 4 ms fiber hops.

The broker exposes its cursor. The application records which head of line it passed over. Review looks for the last such contest that still left enough time for the observed downstream work. If every contest was already too late, it shows the first one. A missed turn identifies a real choice. Changing the corresponding pin can change earlier decisions too, so the replay measures the entire run again.

**Review findings.** The art reviewer chose the recessed wall between the existing rails for a cast nickel bearing. Reusing the original roller gates keeps the mouths, mast and ears visible. The reviewer checked the register on a 390 × 844 phone at DPR 2.625, saw the animated release and verified that Undo restored the same paused frame. The hands-on reviewer caught the Step button shifting with caption length. The fixed plate now holds its position across all eight pickups, including at 360 × 640. The gold edge appears only while a paused pin is physically engaged. The teaching reviewer found a second case where changing an earlier pin put rush ticket 7 into PostgreSQL by 418 ms. The selected ticket now retains its pickup wait during service, so the player can compare 322 ms still waiting with 240 ms spent in the queue before service.

[Dispatch tests](../../app/src/lib/pallet/__tests__/wheel.test.ts) compare all eight patterns, manual and uninterrupted runs, a quiet gap, reduced motion, the two ticket comparisons and contested versus solo pickups. Browser checks caught and fixed a stale explanation when stepping twice without selecting a ticket. The checks also cover the bounded Undo history and fixed control positions. The 72 baked poses match their source renders. All 2,198 tests passed, as did Svelte checks and the production build. The six-floor browser replay returned the same 45 ticket receipts on desktop and phone after the change.

One limitation remains on short phones. At 360 × 640 the wheel and Step are in reach together, but the detailed receipt can require scrolling down. A human test still needs to ask players to predict which line wins after one empties and refills.

## Follow one request • 14 December

[Watch the 13-second editor comparison](recordings/editor.mp4) · [Play The morning edition](http://127.0.0.1:5197/preview/pallet-yard?level=3) · [Paused phone view](construction-images/yard-pickup-phone.png)

**Question.** Can a player tell that an editor received old data even when the replica looks up to date at delivery?

Three independent reviews found the same blind spot. A hands-on player tapped the moving tray at 212 ms and selected nothing. The live description only said “service” at the warehouse. The art reviewer compared selected and unselected frames at 304 ms on desktop and phone. All 121 changed pixels belonged to the square on the vacant crane slot. The teaching reviewer noticed that the replica catches up between pickup and delivery. Inspecting the final shelves can lead to the wrong diagnosis.

Select ticket 4 or tap its pallet. An ivory E identifies the editor. Brass clips follow the selected carrier through the crane, queue, service and return. A gold pulse identifies its fiber hop. Tap a different tray to switch jobs. The clip stays with the same order when changing a route. After finishing, use **Show pickup**, **Show write** or **Show drop** to pause the same workload halfway through packing the reply. Resume continues on the existing simulation clock. Finish returns to the results.

Install a read replica, link Copy, route public reads to B, then change only the editor destination. These are matched runs with seed 7143, eight requests and an 850 ms window.

| Editor route | Selected tray at 343 ms | Reply at 384 ms | Timely and correct |
|---|---|---|---|
| B, read replica | Original | 184 ms, no queue wait, old copy | 7/8 |
| A, PostgreSQL | Sealed | 184 ms, no queue wait, fresh copy | 8/8 |

The read completes at 336 ms. The replica accepts the correction at 366 ms, after the reply left the shelf. The returned pallet keeps the edition it actually fetched. As a second test, Encore ticket 6 can return stale data from the CDN in 136 ms or fresh data from the primary in 184 ms. The faster route misses the freshness promise.

The art reviewer confirmed that deselecting now removes the clips on the lift while the credential stays. A further frame check exposed a collision with the next arrival. Packing the response on the pivoting shoe freed the lift. The reviewer rechecked both trays at 4.5 seconds and both returned editions at 12 seconds in the clip. The original RabbitMQ roller animation exposes its parcel positions to the tracking tool. Its pickup timing and the fixed 4 ms fiber cost are unchanged.

Browser checks covered 1280 × 900 at DPR 1.25, 390 × 844 at 2.625 and 414 × 896 with reduced motion at 3. They included tapping the active handoff, resuming, switching the editor route, replaying the eighth spill from Two busy studios, and following a rush job on the upper queue. [Replay tests](../../app/src/lib/pallet/__tests__/inspection.test.ts) verify both destinations and identical final results after inspection. The comparison tests whether the evidence is visible. It leaves open whether first-time players can predict the outcome without the captions.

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

We replaced the suspended slot diagram, storage strip and freestanding priority rack with orthographic castings. The dock lifts a tagged pallet down its right mast. The top and bottom queue decks share a RabbitMQ head. A blue two-story PostgreSQL warehouse and a lower orange CDN share a receiving socket and a recessed port for an optional link. A slot with a request slip is different from a stored carton. The red double stripe marks the newer version.

| Assembly | Visible action | Source of motion |
|---|---|---|
| Crane and freight lift | A pallet moves down the gantry to the terminal and returns to its original socket | Dock handling, reply collection and completion |
| Node.js | The carousel carries a slip or carton. A mechanical switch raises the selected A or B contact | Dispatch to fiber send |
| RabbitMQ | Two roller gates and one pneumatic head. The orange upper lens or teal lower lens flashes at pickup | QueueLine snapshots for each class, using the same broker decision |
| PostgreSQL | A winch moves the pallet. A telescoping fork inserts the carton or draws a copy from one of two shelves | Active read/write service interval |
| Read replica | Mint bands mark the second warehouse. Its copy press accepts changes from the primary and its lift serves reads | Asynchronous stage, send and apply |
| CDN | A spring-loaded arm pulls a hit from the shelf. A miss opens the shutter. A pivoting shoe carries the empty tray to the side port and brings the refilled tray back | Cache service, fetch, fill and invalidation |

One reviewer found that a full-sized crate spilling implied loss of stored data. Waiting packets now carry small paper slips. Another spotted a red square floating above the dropped job and a pallet hanging off the gantry. A lamp now mounts directly to the receiving bay. A lift shoe supports the tray above the jack. The independent reviewer also reproduced a one-pixel phase shift on a 390 × 844 phone at DPR 2.625. Aligning both native spans gave a 483 × 567 canvas with a 966 × 1134 physical image and preserved paired pixels during motion and pause.

In Two busy studios we tightened the second burst. At 419 ms jobs 6 and 7 occupy both waiting places. The receiver rejects job 8 at 420 ms before storage service. The dock retains a cross and the ticket retains the timestamp. In a simulator-only comparison with a third waiting slot, the same job succeeds too late. Both single-disk arrangements deliver 2/8 on time. Splitting ownership by shape delivers 8/8. The newsroom also uses the bounded receiver. A zero-buffer test rejects a concurrent update without changing the record.

## What the art reviews changed

The first PostgreSQL version put an elephant on top of several competing bases. Its drawer and the loose carton appeared to do separate jobs. The new model gives the winch, two shelf openings, and receiving socket one housing. The elephant survives as a cast relief on the side. The fork, table and carton use the same projected coordinates. A separate foreground pass lets the shelf lip cover the bottom of the carton. The alarm sits on the opposite post so it never hides a revision seal.

Slow playback revealed a tray cutting across the case during a cache fetch. A jointed shoe now swings around the corner on both machines. A second reviewer noticed the first sharding comparison hid the other destination. The revised reel shows both warehouses at once. This makes it possible to check that the orange records moved and survived.

The warehouse uses 37 poses per shelf. The workshop renders the entire lift and case together for occlusion, stores invariant pixels once, and packs just the moving regions. In a frame comparison this reduced the PostgreSQL sheet from about 2 MB to 559 KB with identical rendered pixels. Tests cover contact at both ends of each lift, retrieval, and pivot stroke. The art supports two distinct records per warehouse. Expanding that limit needs another physical shelf.

[Overflow during the burst](construction-images/yard-overflow.png) · [Queue tower](construction-images/yard-dispatch-phone.png) · [CDN fetch](construction-images/yard-cache-phone.png) · [Replica copy chamber](construction-images/yard-replica.png)

## Reproduce the study

Run these commands from `tools/art/lunar` with the workshop dependencies and Chromium installed. Omit `--verify` to rebuild the respective sprite sheet. The recorder needs FFmpeg with libx264 on the path and the local development server on port 5197. It generates the silent MP4s linked above. The original full playthrough predates the two ticket inspection experiments. The normal-speed capture uses an isolated browser context. If the dev server is busy rebuilding, run `--play-only` with `YARD_URL` pointing at a local preview of the production build.

```sh
node bake-pallet.mjs --verify
node bake-switch.mjs --verify
node bake-vault.mjs --verify
node bake-edge.mjs --verify
node bake-wheel.mjs --verify
node record-yard.mjs --play
node record-yard.mjs --editor
node record-yard.mjs --dispatch
```
