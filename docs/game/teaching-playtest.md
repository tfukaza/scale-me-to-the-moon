# Learning the workshop by playing it

Desktop pass on main, 2026-12-16. Isolated Chromium at 1360 × 810, DPR 1.25. I started at the title screen with no game save. I used the mouse on machines, cables and trays, watched the first run at 1×, and used Finish for matched comparisons. I kept the inspector closed. Counts below are the game's displayed checks. Each comparison started at simulated zero with the same goal's built-in workload and no warmup or seed override. The clock shown at Finish can change when the design changes.

I played the first lesson before reading implementation or solutions. I jumped to lessons 8, 12 and 13, then played the corresponding Campaign chapters. They measure transfer from practice, not an uncoached first attempt. I checked the source after the Junior trials, before solving Staff and Senior. I did not test phones, keyboard-only play, every lesson, the older Scenarios desk or the optional shifts.

## Where I got stuck

1. **The first placement.** In [lesson 1](/tutorial), I chose Launch dock and clicked a deck tile at (450, 435). The green preview stayed near (355, 427). The instruction still said to place it on the deck. I put down Node.js and PostgreSQL, then realized I still needed the dock. Clicking near the preview at the left edge worked. I repeated the miss at (650, 381) on the empty Campaign board. Say that the crane needs an edge and ask for a click on its outline. The [placement code](../../app/src/lib/pallet/works/ConstructionTools.svelte) already distinguishes a missed click. Use that state to explain the constraint.
2. **Two different cables.** In [Two shelves](../../app/src/lib/pallet/works/kit-path.ts), I tried to drag Fiber from Node.js to Replica and clicked Node.js again. “Pick the first machine” persisted. Only PostgreSQL and Replica were highlighted. Their cable removed “Unwired”, but the same kit was still 16 ms late after 27 ms of disk wait. Changing Public reads on Node.js made a second cable appear. Distinguish copying from serving. A label such as “Copying · no reads” would tell me why a connected replica did no useful work.
3. **Where the fault points.** The Staff platform originally marked PostgreSQL for both excess tokens and a slow review. Its only choice was Checkpoints. The result was stored there, but changing other machines fixed both failures. This pass moved token evidence to the work that spent it and kept the saved result as the endpoint for latency. A fresh run showed Celery spending 3,600 tokens on refunds out of 9,000 total. Switching back to sequential checks on a restored two-slot build highlighted Node.js at 1,872 ms. The saved winning build passed again on reload. See [trace](../../app/src/lib/pallet/works/staff-ai-agents.ts) and [tests](../../app/src/lib/pallet/works/__tests__/staff-ai.test.ts).

## What I could learn from the floor

**Tutorial.** Dock → Node.js worked with two clicks and Node.js → PostgreSQL worked by dragging. The [cue](../../app/src/lib/pallet/works/tutorial.ts) named Node.js, then pointed to a tray icon and the left bay. I tried Play early. Red marks on the dock and the missing receipt made the failure visible. Echo alone served 0 of 3 correctly, Store on the left served 1 and Clone on the right brought it to 3. Keep the deliberate partial run. “Delivery · 128 ms” on a pass looked late against “80 ms each”. Label this [clock reading](../../app/src/lib/pallet/works/PalletWorks.svelte) “at 128 ms” or show the individual trip. Lesson 8 went from 7 to 8 after rerouting receipt reads. Lesson 12 went from 0 to 4 after issuing IDs at enqueue. In lesson 13 I reached the duplicate award after changing ACK, then switched to Campaign.

**New Grad 6 and Junior 2.** In `morning-edition` (317 ms), the starter, an unwired shelf and the copy cable alone all scored 4/7. Sending public reads to Replica scored 7/7. Next goal, Rae got v1 instead of v2. With receipt → Primary scored 8/8. In [breaking-news](../../app/src/lib/pallet/works/path.ts), local confirmation at 53 ms preceded remote apply at 132 ms. Both sites raised qualified confirmations from 0 to 2. Decline during the cut raised pre-commit rejections from 0 to 1. Waiting for lease expiry alone left 1/3 correct. Adding promotion gave 3/3. Ignoring expiry exposed an overlap at 265 ms. Reverting either earlier protection still failed its own check on the final load. Keep those policies on their owners.

**Junior 5.** In [upload-intake](../../app/src/lib/pallet/works/line-upload.ts), Finished returned Ada's ID 1,044 ms after upload. First byte returned an ID before a queued job existed. Both scored 0/4 in the 7 s run. Enqueued scored 4/4. I carried the worker's SQL connection into Four judges. The same eight files and four observers per file ran for 10 s.

| Poll interval | Steady | Back off after Queued |
| --- | --- | --- |
| 100 ms | 4 valid IDs, first poll refused | 5 valid IDs |
| 250 ms | 6 valid IDs, upload refused | Pass |
| 500 ms | Pass | Pass |
| 1 s | 3 results seen within 600 ms | 5 results seen within 600 ms |

At 1 s steady, Ada's last judge saw Done 837 ms late relative to completion. Show the ID and its saved status beside the returning poll when paused. The third load interrupted one of four uploads in a 7 s run. Whole files peaked at 34 MiB against 8 MiB. Chunks left 6 MiB on disk. Delete cleared it and passed with both 250 and 500 ms, steady or backed off. The lighter load also let 250 ms steady pass despite failing Four judges.

**Junior 6.** In [receipts](../../app/src/lib/pallet/works/junior-line.ts), Handoff lost order 1. Commit alone doubled order 2 to 20 points. Both scored 5/6. Buyer uniqueness scored 4/6 and Order scored 6/6. I tried all 16 [attempt and delay pairs](../../app/src/lib/pallet/works/line-cards.ts) with Commit and Order on Shard outage. Four passed in 12 s with six valid credits and one bad job.

| Total attempts | Now | 1 s | 2 s | 4 s |
| --- | --- | --- | --- | --- |
| 1 | 3/6 | 3/6 | 3/6 | 3/6 |
| 2 | 5/6 | 5/6 | 5/6 | Pass |
| 3 | 5/6 | Pass | Pass | Bad job pending |
| 6 | Pass | Bad job pending | Bad job pending | Bad job pending |

The 3 × 4 s run showed the next attempt at 13 s. Preserve that evidence. Poll cadence, acknowledgement, attempt count, delay and uniqueness belong on existing machines. They each changed a measured result.

## Which choices need a visible machine

- [Senior video-site, goal 1](../../app/src/lib/pallet/works/senior-video.ts) offered 24 blueprint and 36 package reads per second over 20 s. Blueprint p95 fell from 240 ms to 105 ms with A at 2× or 134 ms with A and B at 1× each. Both passed. The second host left the same single Node.js visible. Give B its own host and service path. The same issue applies to the replica and per-site Redis options by source inspection. Keep a capacity dial on each host. I did not play the later outages.
- [Staff agent-platform, goal 1](../../app/src/lib/pallet/works/staff-ai.ts) offered 12 orders over 18 s. Connecting Redis to Celery reduced tokens from 9,000 to 7,200 against 4,800. Fitting local Celery on Node.js brought review latency to the foreground at 2,222 ms. A second slot reached 1,872 ms and Together passed at 1,472 ms. Keep the local socket and separate shared cache. Make the main and express queue lanes and their dedicated slots visible when selected. Their routing and eligibility can stay in the tray. I inspected those controls but did not run the later rush.

## Retest after the first attempts

The launch cue now directs the player to the edge and a misplaced click points back to the outline. The launch test rebuilt a missing dock and cleared all three orders. The delivery panel shows the trip duration when measured, separately from the replay clock.

In Two shelves, drawing the writer cable alone now shows **Copy only**. The replica received the update but served zero reads. Drawing the Node.js cable cleared that label, moved all six visitor reads to the replica and passed 7/7. With the receipt still following the public route, Rae got the old nozzle. Sending her to the primary raised the result to 8/8. Lesson 8 now demonstrates both physical connections.

The independent agent's first attempt covered selected goals. The broader automated desktop runs exercised the New Grad and Junior starters and solutions, all 116 Campaign goals with restoration, all 19 tutorial lessons, and seven crafting shifts. A human study of discoverability remains open. The separate Senior Site B and Staff queue lanes identified above remain represented through controls.
