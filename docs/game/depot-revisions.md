# Which tank reached the crew?

Desktop Campaign review, December 16, 2026. A first-time agent played the depot. Two other agents investigated capacity and latency. Follow-up desktop runs used separate Chromium profiles. Independent human feedback remains open.

## The blueprint depot

[Watch Kit 216 leave with the old tank, then fetch the new one](recordings/tank-recall.mp4). After the change, compare Stored row at 5.4 s with Delivery at 7.45 s. The same order can have two different tanks in those views. The master has changed while PostgreSQL is still catching up on copies.

| Goal | What happened on the floor |
| --- | --- |
| First batch | An index took 320 ms. Scanning took 140 ms. |
| Larger batch | The scan served 2/32 in time. Indexing reached 10/32. Skipping a redundant master lookup reached 32/32. |
| The recall | Among 217 plans, 73 refer to the changed tank. Embed later acknowledged the master after 3 ms with 73 copies pending. Kit 216 left the desk at 200 ms. PostgreSQL began its read at 204 ms. Skip delivered a stale tank at 232 ms. Join master fetched v2 and delivered at 256 ms, taking 56 ms instead of 32. All ten orders passed. |
| Final burst | Wait for the copies, then Join master served 10/32 in time. Skip served 32/32 on the same saved stock. |

**The save has its own deadline.** Updating the master and 73 copies costs 74 × 3 ms. A 222 ms save missed the recall's promise by 22 ms. The final burst allows 240 ms for the same work. Previously the inspection applied the 200 ms read deadline to both saves and selected the successful save as the cause of a slow batch. Now the final burst points to Kit 211. It left at 360 ms, spent 168 ms queued and arrived at 584 ms, taking 224 ms in all. Rewind to 222 ms on the winning build and the save shows no failure.

A reference is the next visual gap. With a key in the tank socket, the cutaway says “Tank tag 1” above an empty cradle. Show a small physical tag there once the shared packet format is available. Keep a saved reference distinct from a missing part and from the tank fetched at read time.

## Six launch crews

![First engine with a plain v1 tank and second engine with a striped v2 tank above identical nozzles](art/tank-revisions.png)

[Watch the old and new tanks move through the press](recordings/tank-press.mp4). In New tanks only, pressing on save lets the first read start at 148 ms, well before the commit at 386 ms. Four orders are stale. Change only the press to On order. The save and first read now meet at 146 ms. Both spares arrive within 64 ms and the last rocket within 268 ms. All eight orders are current.

At 4.3 s the recording seeks to warmup. At 6.45 s it seeks to the first repair. Both strokes run at 1×. Look at the tank on the left ram as it rises. The old tank has a plain green barrel. The new one has two ivory bands. A shared mask follows the barrel through the lift, storage, inspection and press. Steel, the valve and the outline keep their original pixels. Rewinding from 175 to 168 to 46 ms restores the right part, including with reduced motion.

Two different recipes have the same finished housing. One shared nozzle at 266 ms has tank v1 and nozzle v2. New tanks only at 168 ms has tank v2 and nozzle v1. The stroke now carries the exact pair read from the row. A second stroke still collects the finished engine on the same anvil. In The launch window, pressing on save with an engine key took 252 ms for the last rocket. Copying the finished engine raised the spare time from 48 to 76 ms but brought that rocket home in 184 ms against 204 ms allowed.

### Verification

The first-time agent retested the depot at 1440 × 900, 1280 × 720, 1024 × 768 and 1280 × 800 at a 1.25 device pixel ratio. Follow-up checks at 1360 × 810 and 1.25 covered press inputs, a saved rebuild, the cone handoff, reload, rewind and reduced motion. No browser errors appeared. Both recordings are 1280 × 800 at 30 fps, 390 and 300 frames respectively. Pause held the dock near 259 ms and Resume continued the lift. The part and joint art checks passed. The two shared framework suites passed all 12 checks. Svelte reported zero errors or warnings. The production build passed with a large-chunk advisory. These checks cover selected desktop goals.

## Competing for slots

A reviewer played all four Assembly shift goals. Requesting ten Pods and varying slots per Pod from 4 to 1 to 4 to 2 still works. The last goal also accepts five Pods. Reload kept both builds.

The following is a **simulator study for a possible fifth goal**. H1 already costs 6.2 credits for ten slots. Submit two kits at 1 s. Ship one by 8.1 s and both by 12 s. A blueprint reader on H1 starts with one two-slot Node.js Pod and can scale to three. Require 99% of 3,170 reads within 200 ms. Offer 160/s during seconds 2–4, 300/s during 4–6 and 450/s during 6–11.

| Assembler Pods × slots | Two deliveries in ms | Timely reads | Consequence |
| --- | --- | --- | --- |
| 10 × 2 or 5 × 2 | 8,076 and 8,076 | 0 | Assembler fills H1 first |
| 4 × 2 | 8,076 and 8,076 | 1,584 | No room for reader growth |
| 1 × 5 | 5,477 and 9,954 | 2,743 | One slot stranded |
| 1 × 4 | 6,004 and 11,008 | 3,170 | Pass |
| 2 × 2 | 8,076 and 8,076 | 3,170 | Pass |

The table uses seed 7143, no warmup and Assembler registered first. Two of 25 designs won. Both winners survived seed 9123 and reversed registration. A fixed two-Pod competitor allowed an inherited ten-Pod win when registered first. A growing reader gives the player a better reason to leave room.

At 5 s in the five-slot build, show a two-slot reader waiting beside the last free slot. Its first missed read comes at 6,652.89 ms. The Junior trace currently combines the groups under Assembler and routes the reader's replies to RabbitMQ. Separate placement and return ownership before offering this goal. Keep the reader installed but idle earlier in the scenario. Charge for the host and grade both customer promises.

## Time spent before a refusal

**Mission relay.** In the final goal at seed 7143, use weighted routing, zero TTL and a 40 ms circuit. West / East / Editions at 2 / 2 / 3 delivered 43.41% of 5,400 reads in time. Of 2,573 refusals, 2,572 reached Editions with less than 15.36 ms left. Follow the request leaving at 6,220 ms across builds, since event numbering can change.

- At 2 / 2 / 3, #852 took a 4 ms hop, waited 166.36 ms at East, spent 11.36 ms on CPU and took another 4 ms hop. Editions had only 14.27 ms left. A clean completion with both return hops needed 19.36 ms.
- At 2 / 3 / 2, the same request reached Editions with 180.64 ms left and waited 162.27 ms there. A return via East at 6,417 ms would arrive 1 ms after the deadline. The shift reached 54.46% with 572 refusals and 1,772 late replies.
- At 2 / 3 / 3, #853 took 38.73 ms. The shift reached 97.70% at 10.99 credits. A useful inspection would show the largest upstream wait beside the budget left at admission.

**Control room.** First byte currently issues an ID at 0 ms, before the 32 ms body and the Node.js arrival at 36 ms. Registration consumes 20 ms per level. GET pays 12 ms per level and 2 ms for SQL but stops at SQL. A timing estimate with two 4 ms first-byte hops and an 8 ms GET return puts the ID at 8 ms and the first 404 at 38 ms. It preserves all 36 premature checks. With IDs on enqueue, the estimate gives 153 reads at a 100 ms interval and 117 at 250 ms. Check real gateway, return and registration events after the engine handoff. These estimates and the competing reader are proposals only.
