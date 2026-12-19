# Art and gameplay playtests

[Play the Campaign](http://localhost:5173/campaign) · [Course map](roof-conversion.md) · [Module review](art-module-review.md) · [Building review](art-service-review.md)

Can a player follow one customer’s request, see which machine is responsible for the wait, and predict what changing it will do? Start each pass with that question. A machine can be beautifully drawn and still tell the wrong story.

## How to run a pass

1. Check the [gallery](entity-gallery.md) for existing equipment and variants. Choose a handoff or a weak puzzle. Rotate through the Tutorial, all ranks and the transitions between them. Start from the last passing installation when there is a follow-up.
2. Watch a normal replay with labels off. Ask a second reviewer to follow one building, part or actuator independently. Compare the action to the recorded events, especially when two jobs overlap. Check idle, active, waiting, overload, rejection, recovery, reduced motion and rewind where applicable. Distinguish unobserved cases from passing ones.
3. Change the art, controls or shared mechanics where the evidence calls for it. Consider replacing the entire sprite. Preserve the orthographic camera, real cables, adjacent machines and half-tile payloads. Look for a distinctive working silhouette in the 1950s launch-range style, with restrained futuristic accents.
4. Replay a failure, a win and another workload. Check phone and desktop after a resize. Measure pixel edges, cargo contact, replay timing and the customer’s result. Keep diagnostics optional. Follow [the shared puzzle rules](../../AGENTS.md).
5. Add short observations and remaining leads here. Extend the relevant component review. Record new demos only in playable space-platform scenes with adjacent buildings and cables visible.

## 2026-12-18 · Save and retrieve a pipe at the repair desk

The first Tutorial lesson reuses the registered deck, fiber crane, Node.js roof, PostgreSQL vault, Intake, Call, Reply and roof pallets. The keyed-value application binds the selected address fields before running PacketLine. The shared module grid schedules the belt work and PacketLine supplies the commit, copy and delivery events. [Play The pipe desk](http://localhost:5173/tutorial?lesson=kits%2Fpipe-desk%2F1)

- With one shared slot, both saves commit and Rae's second pickup brings back Bo's green pipe at 505.25 ms. Selecting Pilot account returns Rae's purple pipe at the same time and delivers all three pickups. The PostgreSQL inspector shows two rows. Moving the vault to another foundation kept these readings and the run duration.
- On the direct roof, Rae's first write commits at 44.25 ms and its receipt reaches the dock at 55.25 ms. The first purple copy reaches the dock at 205.25 ms. An independent labels-off review at 390 × 844 and DPR 2.625 saw the checked receipt and the purple copy sit on the red bed after arrival. The failed pickup put the green pipe on the same bed. The small Reply replay readout remains visible with Labels off.
- The same orders passed with a belt leading from Found to a farther Reply. Removing Reply still committed both saves with zero save receipts and zero pickups. This isolates the difference between storage and delivery in the same engine.

## 2026-12-18 · File the plan through the Pack die

The same Pack casting now opens a recessed filing hatch when it receives part of an order. The carton reaches the center on its original belt approach, then lowers behind the nickel sill. Once the press records the filing, the folio rises through the same opening. The next reservation caps the rise, so a newly arriving carrier can take the die. [1× floor replay at 30 fps](recordings/pack-filing-hatch.mp4) · [Desktop and phone contact sheet](art/pack-filing-hatch.webp)

- In Launch Crews goal three, ticket 2 reaches the die at 148.5 ms, files at 149 ms and clears the hatch at 150 ms. The 1× replay sampled six frames during descent and 13 during the folio's rise. Playback stretches the measured strokes that were previously easy to miss between frames. The time shown by the transport is still simulated time.
- Checked the gallery's four hatch headings and the live floor with labels hidden at desktop DPR 1.25 and phone DPR 2.625. In goal two, the finished rocket still leaves from the Pack center at 153 ms. The supplementary sheet rebakes exactly. All 160 existing base and press poses match the original atlas pixel for pixel.
- The Batch rejection at 4,015.80 ms remains open. That trace leaves the active roof when the refusal is recorded. A clearance stroke needs the completed trace and the next actual booking for the same physical die.

## 2026-12-18 · Move the empty PostgreSQL fork before and after pickup

The PostgreSQL fork travels from its home position to the shelf during the first eighth of a read. After seating a write, it returns empty during the final eighth. The load keeps its measured receiver and shelf contacts. The pointer uses the same fork pose as the canvas. [The empty fork on the playable archive floor](art/postgres-fork-stroke.webp)

- In Sky prints goal four, the fork's anchor changed by 29 native pixels at the start of the read at 2,269.36 ms and again after the write at 1,252.70 ms. Both boundaries now sample the home pose. The fork reaches the shelf before the loaded portion of the read and leaves it after the written carton seats. Desktop DPR 1.25 and phone DPR 2.625 agreed at all 16 sampled times. The renderer contract compares both endpoints, the empty travel, the loaded path and the existing batch reset.

## 2026-12-18 · Keep the gold highlight on the selected request

In the 100-building Parallel replay, ordinary playback on a selected roof was highlighting whichever trace appeared first in the current work list. At 15,703.31 ms, the gold lip jumped 74 native pixels from ticket 1859 to ticket 1832 while both cartons stayed on their belts. A customer's trace or **Next module** now supplies the highlight. [Adjacent frames on the live floor](art/roof-request-highlight.webp)

- At 1× and 30 fps, the first trace changed eight times in a 160-frame sample. The new replay showed identical carton positions at every sampled time and kept the gold marker off during ordinary playback. **Next module** still marked ticket 1864 in the Call at 15,721.81 ms. Checked both at desktop DPR 1.25 and phone DPR 2.625.
- Two Pack transitions remain visible on both viewports. In Everything app Batch, ticket 292 disappears from the die at 4,015.80 ms when Pack records a missing result. In Launch Crews goal three, a carton switches to a filed folio at 149 ms. The successful transfer from Pack in goal two stays continuous across the 153 ms handoff.

## 2026-12-18 · Read the Intake buffer from either side

Raised the PostgreSQL shutter register onto a nickel shelf beside the Node.js Intake rollers. The register uses the free shoulder when the outlet turns, keeping the console within the fitting's one tile. The console and cartons now draw in order of their deck positions. [Live Parallel floor at four camera angles](art/intake-shutter-console.webp)

- On the Everything app Parallel roof, the same register showed zero, one and two waiting tickets at 9,000, 9,195 and 10,574 ms. The light remained visible at each angle during the two occupied samples. Native crops matched pixel for pixel on desktop DPR 1.25 and phone DPR 2.625. The gallery shows all three amber windows and both mountings.
- Checked the fixed worker lane in Flight computer while a carton crossed with an empty buffer. Checked both directions of the sideways outlet on the Standard floor at the same desktop and phone densities, including a second direction fitted through the roof editor. The 90° view of that second fitting compresses the gap between the gauge and the carton. The carton clears the register along the roller path.
- Rechecked the two Turn visibility swaps. Holding the later carton at its measured inlet seam and releasing it after the Turn clears gives enough room in both traces. The straight route can move two trays together. On the right angle the earlier tray must reach the outlet seam first. Both still need a reservation spanning the two contacts so exact seeks preserve the wait and release.

## 2026-12-18 · Keep the return tray on its own rollers

Checked Call/SQL and the Belt/Turn in the gallery and on the 100-building Parallel roof. The renderer now finds the belt joint from the Call's physical return well. A queued carton can stay on that well's rollers until the preceding carton has cleared enough space on the belt. The Send well still identifies the logical Call in the trace. [Uncut return handoff at 1×](recordings/call-return-belt-queue.mp4)

- Ticket 1864 previously reached the Turn joint, disappeared at 15,724.31 ms and reappeared at 15,746.31 ms. It now remains at the same return-well position through the booking, then follows ticket 1862 into the freed joint. It stayed visible through all 126 sampled frames of this handoff on desktop DPR 1.25 and phone DPR 2.625. The isolated rendering contract verifies the return pose, the incoming pose and the shared seam.
- A repeat scan across 56,927 Parallel and Batch event boundaries found no same-ticket jumps greater than five native pixels and three remaining waiting visibility transitions. Ticket 2225 gains a seat only after one of the two preceding cartons clears. Tickets 2229 and 2650 briefly share the Turn's center claim with an incoming carton from a different belt. These need more physical queue space or a shared center reservation.

## 2026-12-18 · Raise one carton per return lift

Checked the Call/SQL and Reply poses in the gallery and on the live 100-building Parallel roof and the Node.js pipe workshop. A returned load stays below its well until the measured return reservation starts. The carriage and the returning inlay follow that same stroke. Reply lowers the carrier before transmission and raises the empty plate during the end of the measured wire trip. [Uncut Call replay at 1×](recordings/booked-return-lifts.mp4)

- App-4 previously showed headline tickets 2213 and 2215 on one return lift at 17,574.75 ms. With the new timing the well is clear there, then raises 2213 on its 17,626.31 ms booking and 2215 on its 17,643.31 ms booking. Both screenshots and probe samples matched at desktop DPR 1.25 and phone DPR 2.625. A 116,000-sample pass over each study found no two cartons sharing a visible return lift after the change.
- The pipe workshop's Purple reply starts transmission at 50 ms and reaches the recipient at 54 ms. The carton used to remain visible on the roof after the transmission began. At 49.875 ms the carton is already below the lip, and at 50 ms only the empty carriage remains. The exact departure and delivery time match on desktop and phone.
- A forked ticket was able to reach an occupied Send seam before spacing was applied. Claiming the same seam from departure keeps ticket 1503 on the preceding tile as ticket 1501 waits. When two half-tile footprints touch on perpendicular belts, floating-point roundoff no longer hides a waiting tray for a frame.
- Comparing the same ticket immediately before and after 56,927 Parallel and Batch event boundaries found no position jumps greater than five native pixels. Four Parallel waiting tickets still become visible when room opens on crowded treads. These remain open in the visual audit.

## 2026-12-18 · Follow the carton through the departure

Checked Splitter, Merge, Pack and the conveyor joints in the gallery and on the 100-building Everything app. Pack holds the carrier at the die until the product is committed, then sends it from the center. Both Splitter carriers start at the divider and follow their own outlet. A busy receiver holds an approaching carrier at its belt seam. The 1× pacing follows roof work across the floor and gives a two-millisecond transfer about eight frames at 30 fps. [Uncut roof replay at 1×](recordings/roof-continuous-handoffs.mp4)

- In the original Parallel roof, Pack sent request 430 to Reply with a 14.5-native-pixel position change at its booking boundary. In Batch, request 560 did the same. Sampling each study's app-4 at 0.125 ms intervals from 1 to 16 s found 106 and 45 same-ticket movement jumps over seven native pixels, respectively. Neither study had such a jump after the change.
- At 1,045.302 ms in the live Parallel run, ticket 142 reached both fitted Splitter outlets. The two child carriers began at the same divider center. One receiver booked work immediately and the other had a 10 ms wait. Desktop and fractional-DPR phone used the same native path.
- On the same roof, ticket 758 used to disappear at the occupied Filter seam and reappear fully drawn about 25 ms later. It now waits on the upstream tread, then follows ticket 761 to the seam as 761 moves toward the Filter center. Ticket 758 was visible in all 161 sampled frames across that wait and the subsequent release on desktop and phone. Both replays advanced in 0.260 ms increments during the sampled roof work. [Uncut queue replay](recordings/roof-queue-handoff.mp4)

## 2026-12-18 · See several packages on the same roof

Checked the registered Node.js platform, Intake and roof cargo in the gallery and replayed Everything app at 1× with labels hidden. A waiting tray holds at the real belt seam. A tray arriving at a busy Intake rises to the outside roller seat and joins the belt when the recorded reservation begins. [Desktop and phone contact sheet](art/node-roof-concurrent.webp) · [1× replay at 30 fps](recordings/node-roof-concurrent.mp4)

- In the original Batch replay at 3.51875 s, ticket 292 used the Intake while ticket 300 waited 7 ms. The old renderer painted both at the same pixel. In the updated Parallel replay around 9.195 s, ticket 954 waits at the lip while ticket 922 works at the center. Ticket 860 is separately visible at a downstream joint.
- At 5.870 s, six loads were visible at six distinct positions on app-4. The same positions were present on desktop at DPR 1.25 and phone at DPR 2.625. Batch still spends much of its measured time waiting for SQL off the roof, where its data moves as cable signals.
- Node.js reuses the PostgreSQL intake shutters beside the roller seat. At 10.574 s in Parallel, tickets 1064 and 1032 had arrived and were waiting for their first reservations. Two shutters opened on desktop and phone while one tray occupied the seat. The display fills at three waiting tickets. The same model supplies all four headings. A waiting carton can cover the shutters from the 90° and 180° views.
- Default seeded jitter varies spacing between public arrivals. The full 30-second Everything app workload still offers 2,406 requests at the standard setting and 9,631 at 4×. The engine test checks that checkpointing preserves the schedule and that manually timed arrivals keep their timestamps.

## 2026-12-18 · Distinguish the two papers at Merge

Parallel's feed page rides as a wide bound packet and the headline edition stands upright in a nickel holder. Both use the same half-tile pallet. The renderer keeps each paper on its own carrier through the return lift, Merge seats, and Pack inlet. [Labels-hidden handoff sequence](art/parallel-publication-cargo.webp) · [1× replay at 30 fps](recordings/parallel-paper-payloads.mp4)

- In a 4× run, request 142 brought back one page and headline edition 1. Both logical values were 1. The page returned at 1,168.25 ms, the edition at 1,194.25 ms, Merge handed off at 1,207.25 ms, and Pack finished at 1,215.25 ms. The shapes distinguished the two lanes during the wait and handoff.
- Checked both gallery variants and the playable floor at desktop DPR 1.25 and phone DPR 2.625. Verified the atlas and compared all 41 existing cells byte for byte.

## 2026-12-18 · Watch roof handoffs under higher demand

Everything app now opens at **Traffic 4×**. The standard 100-building hybrid offered 9,631 requests in a 30-second shift, compared with 2,406 at standard load. Switching traffic levels starts a fresh measurement with the same floor and keeps the playback speed independent of demand. Batch and Parallel multiply their own study waves and keep the background offers at their original rate.

- On the labels-hidden Parallel roof, one tray previously disappeared between Merge and Pack. Both now travel at half-tile spacing and stay visible until the Pack stroke receives them. Checked an occupied Merge and a waiting Pack at desktop and fractional phone sizes under high traffic. The recording tracks up to six cargo positions on one roof in the same frame. The rendering contract also covers a right-angle conveyor between the two fittings. [Busy Parallel replay at 1× and 30 fps](recordings/merge-high-traffic.mp4)

## 2026-12-18 · Follow a query stamp and two lanes across the roof

The Query Builder stamps a prepared ticket under a nickel press. The Splitter has a fixed fork and two independently driven outlet belts. The Merge keeps each returned tray in its own seat until the second lane arrives, then passes the combined input to Pack. The Call still uses its left send carriage and round and square return wells. [Batch and Parallel floors at 1× and 30 fps](recordings/node-split-modules.mp4)

- Checked the new gallery registrations and the same fittings on the playable Batch and Parallel roofs at 1512 × 950, DPR 1.25, and 390 × 844, DPR 2.625. The labels-hidden reviewer could follow both Splitter outlets and distinguish the two Merge seats from the Pack press. The compact Query Builder controls increased the framed Batch roof from 82 to 165 CSS pixels wide on the phone. Verified toggling Batch keys and rotating while the Builder was selected. The Merge selection now marks the near sill and leaves its two seats clear.
- Watched the Batch ticket hold beneath the stamp and the Parallel lane pair move to Pack. The renderer contract checks the incoming contact at the Merge, both seating positions, and the release through a delayed Pack approach. The Parallel desktop and phone runs delivered 1,867 of 2,566 on time. On the phone, **Next module** advanced to 1.135 s and four camera turns preserved that cursor. Both Batch runs delivered 1,877 of 2,518.
- Verified the atlas bake and compared 794 original strips pixel for pixel, including the Call wells and light gray rims.
- Followed both Merge trays frame by frame on the labels-hidden Parallel roof. The pair now reaches Pack at half-tile spacing, and the first tray stays visible until the press collects it. The checked request joined at 1,301 ms and finished Pack at 1,309 ms before and after the visual change. The rendering test also checks a ninety-degree belt turn between the two modules.
- In Blueprint Depot, the starter scan delivered the three matching rows in 91.5 ms and missed the deadline. Matching Tank and limiting the result to three in Query Builder delivered the same rows in 53.25 ms on desktop and phone. The Send and each return well expose their own controls.
- Reloaded a saved 8×8 roof with a query on Call and a Filter occupying the upstream socket. It grew to 9×8 and fitted a separate Builder. Resizing again and undoing preserved the 9×8 build. With a neighboring building blocking that expansion, the old roof stayed available for repair.

## 2026-12-18 · Follow a Call from key to return well

The desktop schematic inspector widens when a Call or linked receipt is open. Read key and Search table have their own stations. The query arrow runs from the incoming value to the column it is compared against. The reply line branches above the registered Call casting and lands at the physical return wells. A shared lift has one reply branch. The idle lift keeps its installed socket number. The plate follows the floor’s orientation.

- Checked Node.js platform, Call / SQL and Blueprint ingredients in the gallery. On the Batch Study floor, changed the key and match column, switched batching, split and rejoined returns, and turned the floor 180°. The visible socket order reversed and the configured socket numbers held.
- The Key Study receipt connects the Plan’s engine slot to the received Engine. Tank, chambers and nozzle follow the engine spine, with pipe and valve fitted alongside when present. Request #734 showed the wrong engine and pipe with the expected values beside them. Batch page summaries and expandable components remain available.
- A second reviewer could follow the query and reply from screenshots with tooltips closed. Their note about the reply ending above the casting led to the leaders to the active wells. Checked the assignment controls and tooltip keyboard and touch interactions at desktop and phone sizes.

## 2026-12-18 · Inspect a blueprint through its parts

Checked Loose parts, Blueprint ingredients and Roof pallets before baking the orthographic column sprites. The Call editor now shows the incoming and matched fields as two part sockets. Names appear on hover, keyboard focus or touch. The receipt gives each returned part one tile and adds the expected value only to tiles that differ.

- In the Key Study, request #734 showed the wrong engine and pipe together. The other six fields kept their measured values. The Batch Study kept its page comparison and expandable components.
- The uncoached screenshot review read the arrow as a lookup and identified both mismatches. It flagged the batch state and confused the previous comparison label with a timing-only result. The batch button now has a check box and the receipt offers to compare a successful request. Exact field and socket names are still available in tooltips.
- Checked desktop at 1440 × 900 and DPR 1.25 and phone at 390 × 844 and DPR 2.625. Exercised the sprite picker, tooltip focus and dismissal, batch toggle, both return lifts, and the separate SQL deadline editor. The original grid cargo sheet passed its pixel verification.

## 2026-12-18 · Give blueprint columns part silhouettes

Checked Loose parts, Blueprint ingredients and Roof pallets in the gallery before drawing the column glyphs. The lookup and receipt share the same glyph for each catalog family. Chamber A and Chamber B share the chamber silhouette and keep their slot names.

- In [Key study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=keys), checked every part choice in the key selector. On request #734 the wrong lookup showed the same Pipe icon with Purple × 1 expected and Green × 1 received. The family stayed recognizable while the measured variant changed.
- An independent screenshot review identified the pipe, cone, nozzle and tank from their silhouettes. Body, Engine and Chamber needed their labels, which stay alongside the icons in receipts.

## 2026-12-18 · Read the lookup on the Everything app

On [the batch study floor](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=batch), app-4’s Call #9 now reads left to right. The returned `engine_id` is matched against the Engines table’s `id` column. The real return socket is summarized separately from the call outcome. The independent review flagged that the previous Hit and Miss numbers looked like counts, especially when both pointed to socket #5.

- Checked the registered Node.js platform and Call / SQL in the gallery and on the playable floor. At 1440 × 900 (DPR 1.25) and 390 × 844 (DPR 2.625), changed the key source and batching, split the return lifts to Hit #5 and Miss #1, then shared the lift again. Verified the Program, Host and Wiring views and replay from the Last call button on desktop.
- Reset, carry and fleet actions are available under Manage handler. The normal inspector no longer carries a standing instruction line. The review covered the selected Call and its surrounding inspector.

## 2026-12-18 · Keep both crane strands readable from the back

On the half-turn view of the Everything app floor, the shaded jackets fell close to the color of the sky. The same model now uses muted blue-gray cladding around the whole strand. The brighter moving core still marks the recorded traffic. [Half-turn comparison, old glass on the left](art/crane-cladding.webp) · [1× floor replay at 30 fps](recordings/crane-cladding.mp4)

- Compared the registered Fiber crane and the connected gateway corner with the world labels hidden. The desktop and 390 × 844 phone at DPR 2.625 show two distinct strands past the sheaves. The independent review could follow both into the fade at 180° and read the steady cladding as hardware.
- The atlas kept the dimensions, pivots, seams and sampled signal paths for all 36 poses. Checked the half-turn gallery pose at DPR 1.25 and took the crane offline and restored it on both playable viewport sizes. Both runs delivered 1,867 of 2,566 on time after power was restored, the same count as before the material change.
- All 115 tests, the atlas verification and the production build passed. The type check reported a `target.programs` error in the handler rollout test while the gameplay changes were in progress.

## 2026-12-18 · Turn the camera around light gray Node.js decks

The raised rims are light gray with dark corner caps. The orange belt guides remain visible inside the rims. **Rotate view 90° clockwise** turns the Everything app layout from the zoom controls. The shared module grid, belt arrows, fiber collars and underground crossings turn together. The fiber crane uses the same model in all four views and the hanging strands stay vertical. [Two angles on a three-floor stack](art/node-view-quarter-turn.webp) · [1× floor replay at 30 fps](recordings/node-view-quarter-turn.mp4)

- Checked the playable 100-building floor on desktop and a 390 × 844 phone at DPR 2.625. All four turns preserved app-4's selected Pack socket and the paused time of 1.000 s. Four clicks returned to the original geometry. The next module advanced to 1.135 s. Desktop and phone delivered 1,867 of 2,566 on time.
- On the rotated floor, widened app-7 from 3×3 to 4×3 using its resize grip. It kept the new footprint when turned back. The three-floor 1× replay ran through two camera turns and delivered 1,876 of 2,566 on time.
- The labels-hidden review followed the packs, return wells and fiber collars around the selected roof. It caught the fixed-facing crane and then checked all 36 updated crane poses for clean, vertical strands. The phone inspector clears the sheaves at each angle. The strands have lower sky contrast at 180°. Other fixed service sprites retain their current facing, and the base hides some rear sockets.
- The original crane view matches the prior atlas pixels and optical path. The Night Shift Campaign replay ran on both viewport sizes and returned one save and two missing replies. All 114 tests, the type check, both atlas verifications and the production build passed.

## 2026-12-18 · Use orange rims and keep the phone roof in view

The raised deck now has a broad neon orange perimeter. The narrower belt guides and moving chevrons still trace the route inside it. Dark corner caps break the rim where neighboring roofs overlap. [Three floors in Everything app](art/node-orange-rims.webp) · [1× replay at 30 fps](recordings/node-orange-rims.mp4)

- At 390 × 844 and DPR 2.625, the camera previously treated the bottom-docked inspector as a window on the right. The selected roof began about 25 CSS pixels off the left edge. **Host**, **Program**, and **Center roof** now keep the whole stack and both visible plugs in the space above the inspector. Portrait resize and landscape rotation preserve the framing and the paused replay cursor.
- The labels-hidden reviewer could count the three orange rims and distinguish them from the belt chevrons. The gold plugs stayed seated beneath the lowest rim. During the 210-frame replay sample, the desktop view held steady and the phone moved once to clear the new **Last call** row. Both delivered 1,876 of 2,566 on time.

## 2026-12-18 · Color the Node.js perimeter cyan

Neon cyan marks the platform edge, including the lower tiers in shadow. Orange still traces the belts, amber marks the occupied floor, and moving optical pulses stay inside their cables. Dark caps interrupt the cyan strip at the three visible corners. [Neutral and cyan rims on the same stack](art/node-cyan-rims.webp) · [1× replay at 30 fps](recordings/node-cyan-rims.mp4)

- On the crowded app-4 stack, the labels-hidden reviewer could count all three cyan rims on desktop and on a 390 × 844 phone at DPR 2.625. The lateral caps cleared the apparent join to the roof on the right, leaving about 14 physical pixels of separation on desktop and 7 on the phone. In the phone inspector, switching from Host to Program can still push part of the stack off the left edge.
- Checked the shared platform poses in the gallery and the Campaign floor in the production preview. All 111 tests, the type check, the atlas verification and the production build passed.

## 2026-12-18 · Separate the diagonals where Node.js roofs overlap

The broader front lip and raised rear rail surround each pale deck. A dark corner cap interrupts the bright diagonal where a foreground deck meets the stack in projection. An amber window in the front rim follows the parcel already drawn on that floor. [Same view before and after](art/node-deck-contrast.webp) · [1× floor replay at 30 fps](recordings/node-deck-contrast.mp4)

- The labels-hidden review followed the darker rear edge between app-4 and its back-left neighbor. The dark front cap broke the long pale line between the lowest tier and the lower-left roof. Checked both contacts and the nearby belt arrows on desktop and a 390 × 844 phone at DPR 2.625. The upper decks still hide some of the lowest belt.
- The three-floor replay lit only the lowest window in the sampled passage. It was dark at idle and when the parcel dropped into a lift. Resized the paused phone to 430 × 915 and confirmed its replay cursor held. Both runs delivered 1,876 of 2,566 on time. The gallery's **Load window** pose shows the same fixture on a single deck. The Night Shift Campaign replay also ran on both viewport sizes and returned the same save and two missing replies. All 111 tests, the type check, the atlas verification and the production build passed.

## 2026-12-18 · Separate Node.js decks from their cables

Raised the working deck 12 native pixels over a steel base and fitted a thin nickel lip to both visible edges of each floor. The fiber jacks stay at the original wall height. The hardware, belts and pallets move with the deck, and the internal glass channel drops down to the jack. [1× floor replay at 30 fps](recordings/node-platform-rims.mp4) · [Stacked platform gallery](http://localhost:5173/gallery#works-stacked-platform)

- In Everything app, two gold leads stopped short of their plugs when the selection outline covered the last section. Both leads now cross the outline and meet the wall. The labels-hidden review traced the near plugs and checked rear occlusion. The reviewer also checked three floors on app-4 and app-7, plus the resized 4×3 app-7. The shorter resize grip cleared the adjacent plug. The upper decks still hide most of one carton’s trip on the lowest floor.
- Compared desktop and a 390 × 844 phone at DPR 2.625, then resized the paused phone to 430 × 915. The starter delivered 1,867 of 2,566 on time before and after the art change. With three floors on app-4, desktop and phone both delivered 1,876. The shared rendering contract checks that the raised Reply channel ends at the original fiber height and that projected sockets stay fixed through a footprint resize. All 111 tests, the type check, the atlas verification and the production build passed.

## 2026-12-18 · Put the PostgreSQL queue on the vault

The drawing archive and desk vaults open the same three amber shutters as the Campaign vault. The red pin marks a recent refusal. The Pod queue gauge stays on the Pods. [30 fps replay from the floor](recordings/postgres-queue-shutters.mp4) · [Drawing archive gallery](http://localhost:5173/gallery#drawing-archive) · [Desk replica gallery](http://localhost:5173/gallery#desk-postgresql-replica)

- In One hot drawing, add a bank on A, finish, then select **SQL queue peak**. At 2,269 ms the replay seeks to six queued calls. The labels-hidden review found three open slats and the red refusal pin beside the lift. Both returned to their dark poses after the queue drained. Checked desktop and a 390 × 844 phone at DPR 2.625. Resizing the phone to 430 × 915 preserved the queue peak and its frame. The red pin is easy to miss at minimum phone zoom.
- In The morning edition, the replica opened the same slats as its read queue built up while the writer stayed dark. Compared the idle and waiting poses with the Campaign writer and replica in the gallery. The slats sit against the left jamb and clear the lift. All 110 tests, the type check and the production build passed.
- Opened the WebGL floor in an isolated preview with standalone levels enabled. The floor initialized without errors. The peak and refusal checks above were on the Canvas floors.

## 2026-12-18 · Keep each tray on its lift

The live Call lowers the tray during its booked Send stroke. Reply closes over the delivered carton before dispatch. Each load uses the same vertical travel as its roller bed. The two actual input trays wait on their own Pack lips, enter the die in order and leave as one carton from the center after assembly. [1× floor replay at 30 fps](recordings/roof-lifts-and-pack.mp4) · [Call / SQL gallery](http://localhost:5173/gallery#module-read) · [Pack gallery](http://localhost:5173/gallery#module-pack)

- The labels-hidden reviewer followed both white slips down before the cable crossings, then the cartons up from separate return wells. The finished carton lowered at Reply. The sequence worked on desktop and at 390 × 844 at DPR 2.625. The same recorded sequence showed all four atlas poses for Intake, both Sends, both returns and Reply. The resized phone held the paused pose.
- Previously the white Pack slip jumped to a carton already at the next seam. The earlier tray now stays at its own inlet until the second arrives. The rendering contract checks the parked position, the committed output at the die, the queued return and the Send reservation before the cable crossing is recorded. The release preview delivered the same 1,867 of 2,566 on time. All 109 tests, the type check, the atlas verification and the production build passed.

## 2026-12-18 · Follow the boxes at 1×

The Everything app’s normal playback slows around real roof work. Selecting a Node.js platform follows work on that roof. Gaps and remote waits play at their usual rate. The **Real time** control plays the whole shift at clock speed. The measured request still determines when each box enters, stops and leaves. [1× replay exported at 30 fps](recordings/roof-at-one-speed.mp4)

- Started the split briefing at 1,000 ms and sampled the next four screen seconds. The previous replay showed app-4 cargo in 13 of 120 frames and at 11 positions. At 1×, the new replay showed it in 113 desktop frames and 114 at 390 × 844 and DPR 2.625. Two boxes shared the roof during the split. The resized phone held the paused replay. **Real time** returned to the original 13-frame sample.
- The original run, new 1× run and Real time all finished with the same 1,867 of 2,566 timely. The shared engine still determines all events, and the replay looks at the next scheduled boundary to find the first occupied stroke. The release phone reproduced the 114-frame sample. All 106 tests, the type check and the production build passed.

## 2026-12-18 · Mark the belt edges in safety orange

Orange guides and matching joint shoes define each Node.js belt against the pale module base. Ivory arrows travel down the connected lane during playback, including the gaps between pallets. The moving belt patches use the shared animation clock. The measured trace still drives each loaded transfer, lift and press. [30 fps live floor replay](recordings/orange-roof-belts.mp4) · [Belt gallery](http://localhost:5173/gallery#module-turn)

- Compared the same straight on app-4 before the first pallet. The treads advanced through the four phases with the orange guides seated. The paused crop was pixel-identical after another 320 ms on desktop and at 390 × 844 on a phone with DPR 2.625. Reduced motion held the same pose throughout the early run. Checked the phone again at 430 × 915. All three runs delivered 1,867 of 2,566 on time.
- The labels-hidden reviewer could distinguish the lanes, arrows and carton during delivery. The guides come closest together around Pack. The rendering contract checks the shared tread at a junction, a disconnected belt at rest and the sampled phase in reduced motion. The bake checks the orange in all four orientations.
- Taking app-4 offline stopped the belt during a running release preview. Restoring power resumed it. The release phone run delivered 1,867 of 2,566 on time. All 106 tests, the type check, the production build and the atlas verification passed.

## 2026-12-18 · Read the belts against a pale Node.js roof

Warm off-white deck plates and pale steel module bases give the dark treads a continuous silhouette. The small stencils point along each belt. Nickel shoes bridge a valid joint. A crossbar caps the end of an open belt. A Call that shares a return lift closes the spare well under a lid. [30 fps live floor replay](recordings/roof-belts-and-underpasses.mp4) · [Everything app’s split briefing](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=parallel) · [Conveyor joint gallery](http://localhost:5173/gallery#module-joint)

- Followed a carton across the joint on app-4 into the red-post Pack. The game used the same pale roof and mounted modules in Twelve different kits. Checked idle and active on desktop and on a 390 × 844 phone at DPR 2.625, then resized to 430 × 915. At 390 px the roof’s last socket was at x217 with the inspector beginning at x251. Both runs delivered 1,867 of 2,566 on time.
- A through-cable now has a steel mouth where it enters and leaves another building’s foundation. Closely packed strands share the opening. The labels-hidden reviewer followed the sideways double run along the neighboring roof’s rear rim, then traced the real underpasses at app-4. The sleeve lips were too dark in the first pass and were lightened to show where the physical jackets pass below the plate. The rendering contract exercises an ordinary pair, a Fabric run, a grazing corner, a termination and working versus capped roof joints. [Cable underpass gallery](http://localhost:5173/gallery#fiber-underpass)
- Rotating conveyor 10 capped a now-open outlet and reduced the timely count to 1,845. Restoring the starter brought it back to 1,867 in the release preview. Both sprite bakes reproduced their shipped pixels. All 105 tests, the type check and the production build passed.

## 2026-12-18 · Seat fiber plugs on their own walls

Each installed jack uses the face assigned by the router. Front plugs and their arrival lights draw against the machine they belong to, before the next machine in depth order. A rear plug can stay hidden behind its casing. Fabric panels stand in the same depth order as neighboring buildings. [30 fps live floor replay](recordings/everything-app-wall-jacks.mp4) · [Everything app hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [Fiber jack gallery](http://localhost:5173/gallery#works-jack)

- The labels-hidden reviewer traced the three gold contacts on Posts. At the neighboring Locations writer, a short horizontal bend had been choosing the front-facing artwork for a rear jack. The registered top wall now keeps that plug and its mint flash behind the vault. Compared the same replay frame on desktop and at 390 × 844 on a phone with DPR 2.625, then resized to 430 × 915. Both live runs delivered 1,809 of 2,406 on time.
- The rendering contract checks that the first connector seats during installation, the second appears after the sleeve reaches it, and a move or removal refreshes their wall assignments. The route retains its registered wall when the lead bends near the jack. Cut and restored the WAN in the release preview and measured the same result. All 102 tests, the type check and the production build passed.

## 2026-12-18 · Show arrivals at the optical contact

Incoming reads carry a neutral address pulse. The receiving ferrule flashes on measured arrival, including a hop that fits between display frames. On the bundled floor, motion and contact light leave the selected gold jacket visible. Each Fabric shutter opens when the signal crosses its own optical lattice. [30 fps live floor replay](recordings/everything-app-optical-contacts.mp4) · [Everything app hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [Fabric panel gallery](http://localhost:5173/gallery#works-fabric)

- Followed white requests and blue replies at the Posts writer bank. The reviewer saw the cream shutter open in 10 of 30 normal-speed frames and caught it beside a white pulse on the gold trunk at 25× slow playback. The shutter reaction stays brief even when the surrounding cable is busy. The cut WAN stayed red and showed zero forward or return transfers.
- Checked at 1,512 × 950 and at 390 × 844, then resized to 430 × 915 at DPR 2.625. Panned the phone to the panel and saw both shutter poses during the live run. Desktop and phone delivered the same 1,809 of 2,406 on time as the before capture.
- The rendering contract checks the panel's own crossing in each direction, including an intermediate passage between display frames. A lost leg and a forward seek leave the receiving contact dark. All 101 tests, the type check and the production build passed.

## 2026-12-18 · Follow the selected building’s cables

Selecting a building lights its incoming and outgoing cable jackets in gold. On the hybrid floor, the tint follows each selected circuit through the physical leads and shared Fabric trunks it uses. A cut link keeps its warning color. The same art treatment marks the connected run in Campaign and the selected patch cord in Sky prints. [Everything app hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [Twelve different kits](http://localhost:5173/campaign?chapter=catalog&goal=1) · [The wrong fins](http://localhost:5173/campaign?chapter=sky-prints&goal=4)

- Clicked the hybrid Posts writer at the right edge on desktop. Opening the inspector moved the writer's center to 1,048 px with the inspector starting at 1,164 px. Repeated the selection on a 390 × 844 phone at DPR 2.625, resized to 430 × 915 and closed the inspector. The gold followed the existing jackets at both sizes and cleared with the selection.
- Selected and cut the hybrid WAN. Its jacket turned red and the inspector reported Offline. The labels-hidden reviewer saw the mint and blue pulses move inside selected ordinary fiber. The thick gold Fabric jacket was readable where exposed. The sampled frames did not establish pulse visibility along that trunk.
- Clicked PostgreSQL in Twelve different kits on desktop and phone, then cleared the highlight with Escape. Clicked PostgreSQL in Sky prints on desktop and checked its patch cord to the panel. The release preview, type check and all 99 tests passed.

## 2026-12-18 · Bundle the Everything app’s service banks

Factory maps now use the same shared lane planner as the workshop floor. The Everything app projects its service links onto ordinary building fibers and shared Fabric trunks between panels. The hybrid shows a single WAN crossing. The service links that use it have short runs on either side, with the measured WAN flight played independently. [Live 30 fps floor recording](recordings/everything-app-fabric.mp4) · [100-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [Fabric panel gallery](http://localhost:5173/gallery#works-fabric)

- On the hybrid, 271 service links share 203 physical runs, down from 271. Routed screen length fell 42% and segment crossings fell from 2,129 to 957 before the elbows were rasterized. The largest single-site floor uses 197 runs for its 270 links. It has two thick panel-to-panel trunks for 72 application-to-writer links. The hybrid has two thick trunks for its local writer links. Each regular building lead meets a panel before it reaches a trunk.
- Compared the same workload before and after the routing change. The hybrid delivered 1,809 of 2,406 on time and the single site delivered 1,889. Their full score records and recorded crossings matched. Cutting the existing WAN on the phone reported Offline and the replay delivered 1,660 on time. The logical link IDs, settings, clock and outcomes come from the same installations. The 60-building floor also retained its full score record.
- Verified the grouped writer bank on desktop, 390 × 844 and a resize to 430 × 915 at DPR 2.625. The independent reviewer found the densest remaining area in the three-panel cluster below the headset row on the hybrid floor. At phone zoom the full bank still needs panning. All 98 tests, the type check and the isolated production build passed.

## 2026-12-18 · Give both MySQL rows their own carton lift

Nickel rollers rise and lower with the held carton. Competing tickets ride a narrow guide outside the window. A committed overwrite lowers the prior carton, clears the sill and raises its replacement on the same bed. [30 fps live floor replay](recordings/mysql-row-lifts.mp4) · [MySQL gallery](http://localhost:5173/gallery#works-mysql) · [The last nozzle](http://localhost:5173/campaign?chapter=seats&goal=1)

- Both rows seated their first cartons at 640 ms. The application-read build let Bo replace Ada’s A1 hold at 650 ms. The red-striped carton lowered before the purple-striped carton rose, and B7 stayed seated. That build answered three of eight correctly and left two wrong records. With the check at commit and all three pickup stamps, Bo’s first claim was refused at 650 ms and Ada stayed seated. That build passed all eight with no wrong records.
- A1 expired at 1,800 ms. B7 held until 2,040 ms, when its carton dropped inside the window and Cy’s refused slip lowered on the outside guide. Bo’s new A1 hold stayed seated during that release and lowered at the accepted pickup at 3,340 ms. The labels-hidden reviewer could follow the two paths even when the pale slip briefly blended into the nickel guide at phone zoom.
- Checked desktop, 390 × 844, and resize to 430 × 915 at DPR 2.625 with the cursor held at 653 ms. All 25,596 sampled blocks at the two phone sizes stayed aligned at two physical pixels per art pixel. Reduced motion selected the committed holder. Rewind restored the old carton. The [Pallet Works practice floor](http://localhost:5173/preview/pallet-works?mode=kits&chapter=seats&goal=1) used the same hardware. The atlas passed reverse draw order. The gallery drew 6,030 combinations, including 93 MySQL poses. All 95 tests, the type check and the isolated production build passed.

## 2026-12-18 · Feed the finished report back through the printer

The token printer holds the completed sheet at the last arrival, then winds it through its guide. The printed lines and heading travel together. The take-up wheel follows the paper and the heading stays visible above the rollers. An unfinished report keeps its partial page. The selectable outline follows the same poses. [30 fps live floor replay](recordings/token-printer-return.mp4) · [Token printer gallery](http://localhost:5173/gallery#works-teletype) · [A word from the pad](http://localhost:5173/campaign?chapter=flight-computer&goal=1)

- Report 1 received its first token at 468 ms and its hundredth at 1,656 ms. The printer held the full page at delivery and kept the heading in its rollers by 1,756 ms. The starter’s first-token p95 was 2,103 ms against 800 ms. Adding a second slot to GPU A passed at 765 ms with all 12 orders correct. The same dock fed report 1 back after its 1,256 ms final arrival.
- In [A slot goes dark](http://localhost:5173/campaign?chapter=flight-computer&goal=2), report 9 waited until 11,812 ms for its first token. Its partial sheet stayed raised with 16 of 180 tokens at close. No collection stroke played. Checked reduced motion, rewind and resize to 430 × 915 with the cursor held. On the 390 px and resized phones at DPR 2.625, all 8,521 sampled blocks retained two physical pixels per art pixel.
- The labels-hidden reviewer followed the paper through the rollers and could distinguish the retained heading from the adapter. Raising and tucking the light row inward exposed its last lamp. The blue active lamp and plug highlights still touch at phone zoom. The atlas passed reverse draw order for all 34 poses. The gallery drew 5,957 combinations. All 94 tests, the type check and the isolated production build passed.

## 2026-12-18 · Keep the last answer above the moving poll relay

The crew’s tracking sign now bolts onto the rear of the dock. A dot marks an issued ID, a chevron shows work in progress, a check shows completion and a cross marks a failed lookup. The lower crosshead travels on nickel guides during a poll. It releases from the height it reached. The upper display changes when the reply arrives. [30 fps live floor replay](recordings/crew-sign-relay.mp4) · [Tracking sign gallery](http://localhost:5173/gallery#works-sign) · [A working tracking ID](http://localhost:5173/campaign?chapter=control-room&goal=2)

- In the first-byte build, the relay rose for the 8 ms poll and showed the cross at the 38 ms reply. It rose again at 138 ms with the cross still in view. The reply at 262 ms changed the cross to a chevron. The same run measured 36 missing IDs and 171 status reads. Issuing at enqueue and polling every 250 ms passed with 117 reads, zero missing IDs and all 12 outcomes correct. Its first reviewed GET arrived at 114 ms and the checked result arrived at 1,658 ms.
- The labels-hidden review found the first sign’s feet beyond the deck. The new foot rail bolts both posts inside the dock footprint. The reviewer could separate the two mechanisms in motion. At phone zoom the closed relay bar can still resemble an underline in a still frame. Checked desktop, 390 × 844 and a resize to 430 × 915 at DPR 2.625 at the same replay cursor. All 10,088 sampled blocks in the sign crops stayed aligned at two physical pixels per art pixel. Checked reduced motion and rewind.
- In [A word from the pad](http://localhost:5173/campaign?chapter=flight-computer&goal=1), the same sign showed the first token at 468 ms and completion at 1,656 ms while its poll relay remained parked. The printer cleared the mounted sign on both viewports. The atlas matched all 28 reply and relay combinations in reverse draw order. The gallery drew 5,935 combinations, including 52 sign poses. All 93 tests, the type check and the isolated production build passed.

## 2026-12-18 · Drop only the checkpoints the crash erased

Hinged flags rise as the tracked review records each check. A RAM loss extinguishes its contacts immediately and releases the flags. The SQL bank stays latched. The floor and selectable sprite outlines use the same poses. [30 fps live floor replay](recordings/checkpoint-flags.mp4) · [Checkpoint bank gallery](http://localhost:5173/gallery#works-checkpoint) · [A review interrupted](http://localhost:5173/campaign?chapter=control-room&goal=4)

- On the RAM build, two flags rose at 456 ms and dropped at the 656 ms crash. The saved SQL checks latched separately at 462 and 464 ms and held through the same crash. With late acknowledgment and three attempts, RAM delivered all 15 orders but repeated five checks. SQL passed with all 15 correct, zero repeats and 6,800 tokens. In [Checks and disputes](http://localhost:5173/campaign?chapter=control-room&goal=1), a single flag rose at 466 ms while the other checks stayed down.
- Moved the RAM bracket away from the orange fiber socket after the labels-hidden review. All three raised caps are now countable. The lowered third flag’s foot still blends into the socket at phone zoom. Checked desktop, 390 × 844 and a resize to 430 × 915 at DPR 2.625 without moving the cursor. The two phone crops each held two physical pixels per art pixel across all 2,586 sampled blocks. Reduced motion snapped to the recorded flag positions. Rewind restored both raised flags.
- The atlas matched the assembled model in reverse draw order and all eight latch combinations on both sides of the deck. The gallery drew 5,895 combinations, including 38 checkpoint poses. All 92 tests, the type check and the isolated production build passed.

## 2026-12-18 · Raise the provider’s occupied pistons

The quota gauge has short parked caps and tall pistons for occupied calls. A striped carriage returns along its own rail during the measured retry wait. It can keep moving while every piston is down. [30 fps live floor replay](recordings/provider-pistons.mp4) · [Quota gauge gallery](http://localhost:5173/gallery#works-quota) · [The provider limit](http://localhost:5173/campaign?chapter=control-room&goal=3)

- With three Main workers and one Fast worker, all three pistons rose at 56 ms. The first refused call raised the flag at 126 ms. The pistons retracted at 856 ms while the flag kept moving through 875 ms. At 876 ms the retry began, one piston rose and the flag cleared. The labels-hidden reviewer could count the pistons and follow the flag on phone. A still image alone leaves room to read the raised count as available capacity.
- In [A review interrupted](http://localhost:5173/campaign?chapter=control-room&goal=4), the crash at 656 ms retracted one piston while the retry continued. Three accepted calls were visible at 726 ms. Compared desktop, 390 × 844 and a resize to 430 × 915 at DPR 2.625 with the cursor held at 856 ms. Reduced motion and rewind preserved the same count and retry state.
- The four-worker setup triggered 15 retries and a 1,168 ms support maximum in goal three. Two Main workers and one Fast worker completed all 15 jobs with zero retries and passed. Verified the atlas in reverse draw order and checked that releasing a call leaves an active retry flag visible. One- and two-socket gauges were exercised in the gallery. All 90 tests, the type check and the isolated production build passed.

## 2026-12-18 · Carry cache tickets on a roller lift

A nickel roller bed moves with the tray inside the cache’s recessed well. The lip covers both as they lower. The pickup brings a copy farther forward before lowering it to the bed. The stored part stays on its shelf. An empty ticket uses the lift during a miss while the bypass opens. [30 fps live floor replay](recordings/cache-lift.mp4) · [Edge cache gallery](http://localhost:5173/gallery#works-edge) · [One more exhibit](http://localhost:5173/campaign?chapter=museum-tickets&goal=4)

- Followed the miss at 184.25–185.25 ms and its empty reply at 189.25 ms. The fins already on the shelf stayed put. The 264.25–265.25 ms hit lowered one duplicate, and the reply reached Node.js at 269.25 ms. The labels-hidden reviewer could distinguish the moving copy after the change in its path. One fin still partly overlaps the original at 264.65 ms. Both sets were clear by 264.99 ms.
- Watched the record exchange at 400–401 ms while the adjacent nozzle stayed in its pocket. On the earlier goal, the 167.25–168.25 ms save used the bypass with its own loaded tray. In [Control room](http://localhost:5173/campaign?chapter=control-room&goal=1), the same rollers worked under Redis’s red casing after the context read reached it at 74 ms. Compared desktop, 390 × 844 and a resize to 430 × 915 at DPR 2.625. Checked exact seeks, rewind and reduced motion.
- FIFO returned all six orders but spent four PostgreSQL reads. LRU returned all six and stayed within three origin reads. The gallery drew 5,806 combinations, including 250 Edge cache and Redis poses. Verified the atlas rebuild and checked that the visible tray target moves by the same amount as the bed in both directions. All 89 tests, the type check and the isolated production build passed.

## 2026-12-18 · Leave open space between equipment bays

The steel follows mounted equipment, on-floor construction lots and routed cables. Separate bays can share a grid row without filling the space between them. The floor uses the same tile faces along the new inside edges. Switches and Fabric panels have whole-tile foundations, and the painted allocation outline stops at the equipment footprint. [30 fps placement and dispatch replay](recordings/equipment-bays.mp4) · [Platform tile gallery](http://localhost:5173/gallery#deck-tile)

- In [The second host](http://localhost:5173/campaign?chapter=kit-service&goal=2), selecting PostgreSQL for placement previews it on its own footprint. The blank standby platform cleared from the rest of the replay. Building PostgreSQL, wiring it and removing the two local SQLite bindings raised the result from one of two correct trips to two of two, with one disk lane.
- In [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4), the 1,023.75–1,027.75 ms upload stayed on the same fiber. Checked desktop, 390 × 844 and reflow to 430 × 915 at DPR 2.625 with the cursor held at 1,026 ms, then checked reduced motion. The labels-hidden reviewer spotted an allocation diamond outside S3. Moving it onto the registered footprint cleared the visible seam and both plugs stayed seated.
- Fitted Fabric to RabbitMQ A in [Eclipse relay](http://localhost:5173/workshops/eclipse-relay). The panel stayed seated during the 0–4 ms dispatch and the encoders stayed on their own bays during the later upload. The largest bank needs horizontal scrolling on a 390 px phone. All four tile variants and all 5,604 gallery combinations drew. All 87 tests, the type check and the isolated production build passed.

## 2026-12-18 · Lower the SQLite file into its drawer

The rollers lower into the recessed well with the old record. The replacement rises on the same bed. A read lifts the existing record under the pen and returns it to its seat. Both roof views use the registered one-tile drawer. The resize handle sits beside it. [30 fps live floor replay](recordings/sqlite-drawer.mp4) · [SQLite gallery](http://localhost:5173/gallery#works-sqlite) · [Rocket kit service](http://localhost:5173/campaign?chapter=kit-service&goal=1)

- The first write ran from 10.25 to 42.25 ms. Fins dropped behind the lip, a nozzle rose during the write stroke and the committed nozzle remained on the bed. Rewinding restored the fins. The same lift was visible on the service floor. In the second goal B raised its unchanged fins at 100.25–132.25 ms while A retained the nozzle from its own write. Checked desktop, 390 × 844, and reflow to 430 × 915 at DPR 2.625. Reduced motion held the stored part until commit.
- The labels-hidden reviewer followed the exchange and the readback. The first handle position clipped its arrow at 390 px. Its final position stays clear of the drawer and inside the editor. The geometry contract verifies deck alignment on odd and even roof sizes. An independent SQLite outage remains unplayed.
- The starter earned one of three correct trips. Redirecting the two empty trays through Call earned all three with the same 42.25 ms commit. Verified the drawer atlas in reverse draw order. The gallery drew 5,604 combinations, including 78 SQLite drawer poses. All 86 tests, the type check and the isolated build passed.

## 2026-12-18 · Keep light inside the Fabric trunk

Burnished shoulders and dark glass keep the trunk readable at rest. The moving pulse has a narrow, coloured wake inside the glass. A save receipt and a publication use separate cores where they share a lead, then each follows its measured branch. [30 fps live floor replay](recordings/fabric-optical-groove.mp4) · [Fabric trunk gallery](http://localhost:5173/gallery#fabric-trunk) · [The broadcast](http://localhost:5173/campaign?chapter=sky-prints&goal=6)

- In Print shop, the address crossed at 2,000–2,004 ms and the blue reply crossed at 2,056.70–2,060.70 ms. The desktop and phone captures show the same native blue footprint at the paused 2,058.60 ms sample. A resize from 390 × 844 to 430 × 915 at DPR 2.625 held the cursor at 2,002 ms. Reduced motion and rewind kept the same glass alignment. The labels-hidden reviewer followed the copper shoulders and found both signals easier to distinguish at minimum zoom.
- In The broadcast, the mint receipt and orange copy left the archive together at 1,252.70 ms and arrived at 1,256.70 ms. The reviewer followed the orange bend and the mint return. The nearer vault hides the mint pulse at 1,254.50 ms. It reappears on its own fiber at 1,255 ms. The gallery shows the fork and a mid-flight cut. An interrupted live crossing remains unobserved on these floors.
- The broken Sky on file starter missed all 280 opens. A detour around the break delivered all 280 and earned the save receipt at 1.8 credits. The repaired straight route and the detour recorded the same 1,124 legs and cost with the same seed.
- The trunk bake passed reverse-order verification. Both cable atlases use the shared model. The gallery drew 5,578 combinations, including 160 trunk poses. All 84 tests, the type check and the isolated production build passed.

## 2026-12-18 · Open the Fabric panel as the signal crosses

Paired nickel shutters expose the optical lattice as the pulse head reaches the panel. The core continues under the cover from the fiber jack to the middle of the panel. Each shutter closes after the crossing. Both floors use the same 2×2 panel and the same four poses. [30 fps close-up on the live floor](recordings/fabric-shutters.mp4) · [Fabric panel gallery](http://localhost:5173/gallery#works-fabric) · [Print shop](http://localhost:5173/campaign?chapter=sky-prints&goal=2)

- Followed an address from the crew at 2,000–2,004 ms. The public panel opened first, then the bank panel by Node.js. The blue return crossed the same panels in reverse at 2,056.70–2,060.70 ms. Rewinding to 1,999 ms closed both shutters. Checked desktop, 390 × 844 and a resize to 430 × 915 at fractional DPR 2.625 with the cursor held at 2,003.75 ms. Reduced motion held the open pose during contact. The labels-hidden reviewer followed both crossings on a phone and found the short pulse harder to see against the bright trunk.
- Fitted Fabric to RabbitMQ A in [Eclipse relay](http://localhost:5173/workshops/eclipse-relay). The shutter opened during the 0–4 ms dispatch across the bundle at desktop and phone sizes. It stayed shut during the later S3 upload, which uses a separate fiber. In Sky on file, the broken starter missed all 280 opens. Restoring the missing trunk tile returned every open and earned the save receipt at 1.8 credits.
- Verified all four atlas frames against reverse draw order. The gallery drew 5,546 combinations, including 50 Fabric panel poses. The render contract checks both directions through the offset junction of an asymmetric hop. All 83 tests, the type check and an isolated production build passed.

## 2026-12-18 · Open the WAN contacts during a private cut

The relay’s two couplers slide back when the private circuit is cut. Ceramic rings and copper faces mark the gap after the alarm goes dark. The couplers seat by the first recorded outbound crossing. Each direction uses its own narrow optical guide. [30 fps slow-motion floor replay](recordings/wan-isolation.mp4) · [WAN relay gallery](http://localhost:5173/gallery#works-wan) · [Mission relay](http://localhost:5173/campaign?chapter=mission-relay&goal=4)

- Followed a call across the WAN at 2,020.36–2,060.36 ms and its return at 2,088.45–2,128.45 ms. At 8,000 ms the guides went dark as the couplers opened. After the outage ended at 9,000 ms, the contacts closed by the first outbound crossing at 9,005.36 ms. The stock run returned 1,436 of 5,400 copies on time. Two West, three East and three Editions Pods returned 5,276 on time and passed at 10.99 credits.
- Checked desktop and 390 × 844, resized to 430 × 915 at DPR 2.625 while the contacts opened, and checked rewind and reduced motion. Also followed the later West power loss in The launch broadcast. The independent reviewer distinguished both gaps through recovery. The nearer cabinet still covers part of the blue return guide from this camera angle.
- The atlas passed the reverse-order bake. The render contract covers overlapping outages, a seated contact at the first resumed crossing, and the reduced-motion isolation pose. The gallery drew 5,500 combinations, including 90 WAN relay poses. All 81 tests, the type check and the production build passed.

## 2026-12-18 · Keep the load balancer’s route visible through the hop

Each NGINX belt has a nickel slide that points along the active route. The slide stays set after the load clears the well, then resets when its recorded fiber hop arrives or is cut. A raised center pawl marks a refusal. [30 fps slow-motion floor replay](recordings/nginx-route-slides.mp4) · [NGINX gallery](http://localhost:5173/gallery#works-gate) · [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1)

- Followed both forward loads at 4–8 ms in Shuttle pickup and the 212–216 ms reply in Missing receipt. The reply dropped through its well at 213.68 ms. On The master changes hands, a denied tank request raised the pawl at 49 ms and returned an empty reply at 53 ms. The starter missed every nozzle deadline. Reserving the first two turns for nozzles passed with seven timely nozzles.
- Widened the arrowheads, reduced the nearby lamps and raised the rear guide above the support. The phone reviewer could follow the raised return marker until arrival. The return pulse is still easier to read than the marker at minimum zoom. Checked both strokes at desktop and 390 × 844, then resized during the fiber hop to 430 × 915 at DPR 2.625 and checked reduced motion and rewind.
- The atlas passed its reverse-order bake. The desk tiers and startup poses use the same slides. The render contract covers a cut before handoff and a cut while the slide is held for its flight. The gallery drew 5,413 combinations, including 125 NGINX poses. All 80 tests, the type check and the production build passed.

## 2026-12-18 · Seat each DNS answer on its own contact

The dish and cabinet pointer now settle against the contact for the recorded address before returning to center. The two contacts follow installation order through camera reflow. The feed horn has a dark collar so its outline stays visible against the moon. [30 fps slow-motion floor replay](recordings/dns-address-contacts.mp4) · [DNS gallery](http://localhost:5173/gallery#works-dns) · [Mission relay](http://localhost:5173/campaign?chapter=mission-relay&goal=1)

- Followed group 32’s West lookup at 2,442.86 ms, missed cached read at 5,014.29 ms and East lookup at 8,442.86 ms. The left and right contacts moved on those lookups. The same dish stayed parked while the crew tried the cached address. The six-second TTL delivered 874 of 1,050 copies on time. At zero TTL the crew received East at 5,014.29 ms and the build delivered 1,049 on time.
- Checked both silhouettes on desktop and 390 × 844 in the first and fourth goals. Resized the paused West selection to 430 × 915 at DPR 2.625 and checked reduced motion and rewind. The independent reviewer could distinguish the two bearings without labels. The red no-answer pose was checked in the gallery and the rendering contract.
- The atlas passed the reversed draw-order bake. The gallery drew 5,413 combinations, including all 75 DNS poses. All 79 tests, the type check and the production build passed.

## 2026-12-18 · Expose the two S3 hoist drives

Each loading bay has an exposed chain guide on its outer jamb. A nickel shoe travels with the hoist and disappears behind the guide’s end caps during an exchange. The shoes and guide slots come from the same model as the cutaway housing. [30 fps slow-motion floor replay](recordings/s3-hoist-guides.mp4) · [S3 gallery](http://localhost:5173/gallery#works-s3) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4)

- Followed the two uploads at 2,027.75–2,031.75 ms and 2,038.75–2,042.75 ms, then watched the old reels clear and the new ones rise. In Eclipse relay, both S3 A hoists followed their own 108–120 ms and 120–132 ms reservations. With both outputs unplugged in Launch replays goal three, the masters waited on their encoder beds. Fitting both private leads stored the two masters at 4,030 and 4,036.5 ms and passed at $16/hr.
- The independent review found the first shoes too close in value to their uprights. Widened the openings and gave the shoes nickel caps. The reviewer could distinguish both shoes during the overlapping exchange and saw the reels pass behind their own sills. Checked desktop and 390 × 844, resized during the stroke to 430 × 915 at DPR 2.625, and rewound in reduced motion.
- The atlas passed the reverse-order bake. The gallery drew 5,358 combinations, including 50 S3 poses. All 78 tests, the type check and the production build passed.

## 2026-12-18 · Open the shutter as the carton reaches the well

RabbitMQ’s roll-up shutter has a nickel shoe and exposed guides. The counterweight drops beside the dark opening. The final fully open pose comes from the shared model. The replay reaches it when the carton clears the outlet well. [30 fps slow-motion floor replay](recordings/rabbitmq-outlet-shutter.mp4) · [Moving pickup poses](http://localhost:5173/gallery#moving-pickup) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=3)

- Followed the 2,727–2,731 ms pickup on the split-bank floor and the 1,652–1,656 ms pickup in goal one. The carton takes a lower arc, then the rim covers it progressively. The roller-end well sits to the right of the shutter. The independent reviewer could trace the descent and spotted a status tab lingering above the rim. Seating the tab on the lid made it sink with the carton.
- Checked the closed, open and cleared poses at desktop and 390 × 844. Resized to 430 × 915 at DPR 2.625 during the descent. Checked reduced motion and the raised gate bank on Launch replays. The standard shutter opens at the existing 2,728.92 ms fiber handoff on both split-bank lease configurations.
- The campaign atlas passed its verification bake. Pixel comparisons limited the shared atlas edits to RabbitMQ’s registered cells. The gallery drew 5,358 combinations. All 75 tests, the type check and the production build passed.

## 2026-12-18 · Pick up the carton from its actual roller position

The standard RabbitMQ rail carries its visible carton position into pickup. A carton still below the inlet stays hidden as its transfer starts. Waiting cartons keep their positions while the rail takes up the gap. In reduced motion, the departing carton stays on its roller until the fiber handoff. [30 fps slow-motion floor replay](recordings/broker-moving-pickup.mp4) · [Gallery pickup poses](http://localhost:5173/gallery#moving-pickup) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=3)

- At 2,727 ms on the split-bank floor, RabbitMQ used to jump the carton eight native pixels sideways and five pixels up before lifting it. The frame at pickup now matches the previous rail position. The carton clears the well at 2,728.92 ms and the fiber reaches the GPU at 2,731 ms. The failing $28/hr and passing $23/hr builds record that same interval. Goal one also reproduced a settled-carton pickup at 1,652–1,656 ms.
- Checked both goals at desktop and 390 × 844. Resized the paused reduced-motion replay to 430 × 915 at DPR 2.625 during the pickup. The independent reviewer could follow the carton from the rail through the well. The dark arm is hard to see at 390 px. After the reduced-motion adjustment, the carton held until the transfer and returned to the same position on rewind.
- Verified the standard rail on the floor and both gallery configurations. The raised gate bank keeps its fitted pickup. The gallery drew 5,358 combinations, including 132 RabbitMQ poses. All 75 tests, the type check and the production build passed.

## 2026-12-18 · Run the Reply signal across the spare row

A glass inlay connects the fixed Node.js Reply bed to its spare edge receiver. It lights during the final half-tile of the recorded belt stroke. The same payload tint continues through the cable on its recorded departure. [30 fps floor replay](recordings/node-reply-channel.mp4) · [Node.js platform gallery](http://localhost:5173/gallery#works-platform) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=3)

- Followed the 139–144 ms Reply stroke into the 144–148 ms queue transfer in the single-queue and split-bank layouts. The direct Reply jack keeps its existing handoff. The $28/hr split-bank starter missed the lease target. The $23/hr build passed with the same first crossing interval.
- The labels-hidden reviewer traced the inlay clear of the belt at desktop and both portrait widths. At 390 × 844 and 430 × 915 with DPR 2.625, the line stays in the spare row. Reduced motion uses a steady highlight just before the receiver. Rewinding clears the highlight before recorded work reaches Reply. Fixed multi-lane worker decks still use their fitted hatches.
- The rendering contract checks that the inlay lights only for a recorded dispatch through its receiver and that its path seats at the shared socket height. The gallery drew 5,292 combinations. All 74 tests, the type check and the production build passed.

## 2026-12-18 · Seat the copper lead on the Node.js deck

A fiber that reaches a spare edge cell on a fixed service deck now seats in the same housing used on the open roof. The cable and receiver share the measured route's endpoint. The belt keeps its fitted Intake and Reply hardware. [30 fps floor replay](recordings/node-spare-edge-receiver.mp4) · [Four receiver orientations](http://localhost:5173/gallery#works-receiver) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=3)

- Followed the upper dispatch at 144–148 ms and the second queue dispatch at 364–368 ms. Both the $28/hr starter and the $23/hr passing build recorded the same four-millisecond crossings. The labels-hidden reviewer could see the cable seat in its receiver. The 390 px view puts the receiver in front of part of the side rack while leaving the active belt exposed. The route inside the deck is still implicit.
- Compared desktop and 390 × 844 and 430 × 915 at DPR 2.625, including rewind and reduced motion. The direct hatch connections in [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) still meet their own castings.
- The receiver atlas verified all four faces. The gallery drew 5,268 combinations. The rendering check reserves a spare receiver only where the edge lacks an installed casting. All 73 tests, the type check and the production build passed.

## 2026-12-18 · Clear the bend outside the GPU collars

The two identical collars can take the queue and return fibers in either order. The shared floor router compares both orders when building the packed paths and keeps the one with fewer overpasses. In Flight computer this lets both jackets reach the left GPU side by side. [30 fps portrait replay](recordings/gpu-clear-collar-approach.mp4) · [Fiber fittings](http://localhost:5173/gallery#works-jack) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=3)

- At 390 px the packed floor went from thirteen overpasses to eleven. At 430 px it went from eleven to nine. The crossing beside the left GPU collars cleared on both widths. The desktop layout kept its three overpasses and original collar order. The labels-hidden reviewer traced both jackets to separate stops on the GPU and flagged a desktop copper lead that appears to end behind the Node.js belt.
- Replayed the 253–257 ms pickup and the 559–563 ms reply on the two-bank setup. The $28/hr and $23/hr builds recorded the same sampled departures and arrivals. The less expensive build passed the lease target. Rewound the reply and resized the paused replay to 430 px at DPR 2.625 with reduced motion.
- The gallery drew 5,265 combinations. The rendering regression now checks both assignments of two fixed wall contacts beside an ordinary third lead. All 71 tests, the type check and the production build passed.

## 2026-12-18 · Give GPU returns their own collar

The GPU chassis has a second fiber collar a half-tile from its queue inlet. The router prefers this return contact when the packed floor gains no overpasses. It keeps the selected jacks fixed throughout the replay. [30 fps portrait replay](recordings/gpu-return-collars.mp4) · [GPU gallery](http://localhost:5173/gallery#works-gpu) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=3)

- Followed the right GPU's 464–468 ms reply and the left GPU's 559–563 ms reply on the two-bank floor. The independent review followed the right return into its own collar, clear of the copper elbow. The narrow layout still has a tight bend above the left GPU that can look like a junction. The two fibers are distinct at the collars.
- Counted the packed overpasses in the actual layout. Desktop went from four to three. The 390 px floor stayed at thirteen and exposed both returns. At 430 px the count fell from fifteen to eleven. Compared both portrait widths at DPR 2.625, including rewind and reduced motion. The $28/hr starter missed the lease target. The $23/hr build delivered the same first reply crossings and passed.
- The atlas passed reverse-order baking, and the gallery drew 5,265 combinations. The rendering check keeps two fixed contacts distinct when another lead uses their wall. All 71 tests, the type check and the production build passed.

## 2026-12-18 · Expose the GPU's queue connector

The queue fiber seats in a low nickel collar on the corner of the GPU chassis. The baked collar and the floor router use the same grid position. The shorter coolant loops stay over the rear fan bank. Both the connected collar and the unused socket are visible at floor zoom. [30 fps floor replay](recordings/gpu-fiber-collar.mp4) · [GPU gallery](http://localhost:5173/gallery#works-gpu) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=1)

- Followed the 148–152 ms queue pickup and the 464–468 ms first-token return, then checked the split banks in goal three. Compared projected routes including goal four's help connection. Forcing all plugs onto the front introduced extra crossings in some portrait layouts. Keeping the queue lead on its own corner held or reduced the crossing count across the sampled layouts.
- The labels-hidden review confirmed that the white pulse reaches the collar without crossing the coolant pipes. On the two-bank portrait floor the right GPU's return lead still runs behind its coolant elbow, and several runs cross above the left fan. Checked desktop and 390 × 844 and 430 × 915 at DPR 2.625, including rewind and reduced motion. The recorded pickup and return times stayed fixed.
- The atlas passed reverse-order baking, and the gallery drew 5,265 combinations. All 70 tests, the type check and the production build passed.

## 2026-12-18 · Raise and clear the GPU prompt trays

Each live GPU socket has a recessed roller tray. The prompt rises inside the socket, the jaws close during prefill, and the decode indicators advance with the measured stream. At the end of a completed reservation the jaws open and the tray returns behind its sill before the socket is reused. A reservation still running at close stays seated. [30 fps floor replay](recordings/gpu-socket-lifts.mp4) · [GPU gallery](http://localhost:5173/gallery#works-gpu) · [Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=1)

- Checked pickup at 152 ms, decode at 452 ms, and the 1,652–1,656 ms exchange on the starter. The labels-hidden reviewer followed the spent tray down before the next pulse reached the bay, with no floating or doubled cargo. The coolant pipe partly hides the fiber contact on phone, and the blue-to-mint change is subtle at the smallest scale.
- Compared the starter's 2,103 ms first-token p95 with 765 ms on the two-slot passing build. Watched the two slots work and release independently, a mounted slot stay locked out, and report #9 remain seated at the 12,000 ms cutoff with 16 of 180 tokens shown. Checked desktop and 390 × 844 and 430 × 915 at DPR 2.625, including rewind and reduced motion. A disconnect during a tray release remains unplayed.
- The atlas passed reverse-order baking. The gallery drew 5,265 combinations. A regression check verifies that one reservation's release clears before reuse without moving a neighboring slot or ejecting a cutoff booking. All 70 tests, the type check and the production build passed.

## 2026-12-18 · Bring models up through Blender's intake wells

A model rises on the roller platen from below its own window. The sill covers the load and the moving hardware until they emerge. A finished print stays on its seat until the next accepted request to that bed is on the fiber. The print then lowers into the well before the incoming model can rise. The lamps and neighboring bed still follow their own recorded jobs. [30 fps floor replay](recordings/blender-intake-wells.mp4) · [Blender gallery](http://localhost:5173/gallery#works-blender) · [The review room](http://localhost:5173/campaign?chapter=review-room&goal=2)

- Followed the 23.75 ms pickup and the 6,023.75–6,027.75 ms replacement in goal two. The labels-hidden reviewer could follow the old print down and the new pallet up with no visible copy outside the well. The neighboring bed kept its own model. The cone and the tip of the rising kit were visible at phone scale.
- Compared the starter's 47.2% timely previews with 100% on the $35/hr installation. Their first pickup and replacement timestamps matched. Checked the upper bed in goal three from its 6,420.25 ms pickup through its 6,920.25 ms proof. Rewound the replacement at 390 px, then resized to 430 px and checked the seated reduced-motion pose at DPR 2.625. A live interruption during the lift remains unplayed.
- The atlas passed reverse-order baking. The gallery drew 5,227 combinations. A new regression check covers a rejected pickup leaving its bed's proof in place, the next accepted pickup clearing that bed, and rewind restoring the proof. All 68 tests, the type check and the production build passed.

## 2026-12-18 · Clamp the pallet in each Blender bed

Hinged steel shoes rise at the corners of each moving platen, catch the pallet rail, and swing away as the bed comes down. Each scanner engages once its own pallet is held. Softer scan lines leave the wire model visible. The gallery shows the same painter with a single cone and two overlapping loads. [30 fps floor detail](recordings/blender-pallet-clamps.mp4) · [Blender gallery](http://localhost:5173/gallery#works-blender) · [The review room](http://localhost:5173/campaign?chapter=review-room&goal=2)

- Watched separate arrivals on A at 34.5 and 43 ms while the other bed was still moving. Followed cone #5 at 2,020.25–2,520.25 ms and an upper-storey cone at 6,420.25–6,920.25 ms. The labels-hidden reviewer saw the shoes catch the pallet edge without covering either model. The shoes are subtle on a phone. The brighter first-pass beam competed with the cone, so the final beam uses a dimmer blue.
- Checked desktop and 390 × 844 and 430 × 915 at DPR 2.625, including rewind across the first pickup and reduced motion with an occupied upper bed. In goal two the starter returned 47.2% of previews on time. Splitting priority to B and adding one slot raised that to 100% at $35/hr under the same work rules. A wire model still appears on its bed at acceptance. A dedicated intake stroke remains open.
- Verified the atlas in reverse draw order. The gallery drew 5,205 combinations. All 67 tests, the type check and the production build passed.

## 2026-12-18 · Seat the film on encoder roller lifts

The shared FFmpeg bench has separate roller platens at its intake and outlet. A reel rises from the inlet, crosses under the optical pin and changes to its mint master finish when work completes. The outlet lowers it under the same sill that masks the platen. The short receiving stroke and the mint light inside the fiber share the recorded upload interval. An outlet without a route keeps the completed reel on its bed. [30 fps floor replay](recordings/encoder-roller-lifts.mp4) · [FFmpeg gallery](http://localhost:5173/gallery#works-ffmpeg) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4)

- Checked the 23.75 ms pickup and the 1,023.75–1,027.75 ms and 1,034.75–1,038.75 ms uploads on desktop and at 390 × 844 and 430 × 915 at DPR 2.625. The independent labels-hidden review followed both strokes and the cable light. The rim remains visible on phone when the descending load blends into the dark well. Rewind restores the incoming reel. Reduced motion keeps the master at the sill until the jacket takes over.
- The two blocked HD reels remain on their encoder beds at 4,026 and 4,032.5 ms in goal three. No S3 write was recorded on the unwired starter. In Eclipse relay, checked adjacent FFmpeg benches during the 104–108 ms upload and the following S3 reservation on desktop and phone. Generic clip records still take the usual route. A cut during the new film stroke remains unplayed.
- Verified the atlas in reverse draw order. The gallery drew 5,175 combinations, including the blocked outlet. All 66 tests, the type check and the production build passed.

## 2026-12-18 · Open an aisle between the encoder leads

In a wide roof view, the first branch of a split-and-rejoin bank moves two whole tiles along each deck axis toward the open roof. In Launch replays this gives the second RabbitMQ feed room to pass behind the first encoder. Both encoder uploads reach their own S3 sockets with no cable overpass. [30 fps floor replay](recordings/encoder-aisle.mp4) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4) · [Fiber sockets](http://localhost:5173/gallery#works-jack)

- The reviewer followed both queue feeds and both uploads with labels hidden. An earlier layout hid the fork by bringing the machines closer together. The final stagger leaves both branches visible. The rear feed still runs close behind the first encoder's reels, with its bend visible above them.
- Checked the 30.75–34.75 ms dispatch and the 1,023.75–1,027.75 ms and 1,034.75–1,038.75 ms uploads on desktop. Compared the earlier outage and both private writes in goal three, and checked the folded row at 390 and 430 px at DPR 2.625, including rewind and reduced motion. Both layouts showed the same recorded S3 writes.
- The gallery drew 5,121 combinations. All 66 tests, the type check and the production build passed.

## 2026-12-18 · Separate the archive's loading contacts

S3 now takes the encoder fibers at spaced sockets on its visible loading walls. The long desktop lead clears the neighboring encoder and reaches the outer socket. The short lead reaches its own plug without meeting the first jacket. Encoded film uses the mint light from its finished reel. [30 fps floor replay](recordings/s3-loading-contacts.mp4) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4) · [S3 gallery](http://localhost:5173/gallery#works-s3)

- Followed each preview from its own encoder through the desktop sockets at 1,023.75–1,027.75 ms and 1,034.75–1,038.75 ms. An independent reviewer found both plugs seated and could follow each lead on desktop and phone. One crossing remains upstream beside an encoder. The portrait layout keeps the two routes separate at both 390 and 430 px.
- Replayed goal three's public outage with one private lead and with both connected. The single lead stored only HD #1 at 4,030 ms. The second lead delivered HD #3 at 4,036.5 ms. Also checked the wider archive installation in Eclipse relay during simultaneous 104–108 ms arrivals. The routes change how far a pulse moves on screen while the shared four-millisecond crossings and stored outcomes stay fixed.
- Checked desktop, 390 × 844 and 430 × 915 at DPR 2.625, including rewind and reduced motion. The new regression check keeps both contacts on the loading wall with a full tile of separation on each side of its centre. The gallery drew 5,121 combinations. All 65 tests, the type check and the production build passed.

## 2026-12-18 · Clear the crossing in the portrait bank

When a folded bank has two branches that rejoin, its four peers sit in circuit order around the outside. The shared feed sits on the row nearest the open roof. In Launch replays this puts RabbitMQ beside Node.js and leaves a separate aisle from each encoder to S3. [30 fps portrait replay](recordings/portrait-fiber-aisles.mp4) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4)

- In goals three and four, the revised packed routes had no overpasses in the portrait bank. With labels hidden, a second reviewer followed the short copper feed and both silver arrivals without mistaking a bend for a junction. The desktop row still packs its silver leads closely beside S3, where they can look like one route.
- Followed the first dispatch at 15.75–19.75 ms and the preview upload at 1,023.75–1,027.75 ms. Compared the same fitted routes at desktop, 390 and 430 px. At DPR 2.625 the resized phone held its replay cursor at 20.75 ms with reduced motion. The touch target still opened the S3 inspector. Recorded transfers and grades agreed across both portrait arrangements.
- All 64 tests, the type check and the production build passed. The gallery drew 5,121 combinations.

## 2026-12-18 · Fit the complete floor on a phone

The shared floor aligns its backing width inside the viewport. A 390 px phone at DPR 2.625 used to receive a 400 CSS pixel canvas. It now gets a 384 CSS pixel canvas at the same two-physical-pixel pitch. Spare deck tiles finish at whole tile seams. The editable roof puts broad service banks in two rows when the full row would overflow. [30 fps portrait floor replay](recordings/portrait-platform-fit.mp4) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4)

- Compared Launch replays goals three and four, Launch screenings and Shuttle pickup at 320, 390, 430 and 1366 px. The reviewer could see the queue, both encoders and S3 at 390 and 430 px. Desktop retains its single service row. The narrow view still has a tight crossing in the middle of the bank.
- Tapped the S3 housing and opened its inspector after reflow. Checked zoom and fit, rewound to the archive write with reduced motion, and resized a paused replay from 390 to 430 px at the same 2,094.73 ms cursor. The board geometry changed while the recorded S3 writes and score stayed identical. Very wide installations still use a scrollable floor.
- Added regression coverage for the canvas width, hit alignment and the seam at a spare deck edge. The gallery drew 5,121 combinations. All 63 tests, the type check and the production build passed.

## 2026-12-18 · Exchange loads inside S3

Each S3 window has a steel hoist and its own sliding jaws. The jaws open before the old load rises into the housing. The incoming load can rise after the window clears. The sill masks the hoist and load on the same two projected edges. A seated load lights the green latch after its write is recorded. [30 fps floor replay](recordings/s3-hoist.mp4) · [Intake and replacement poses](http://localhost:5173/gallery#works-s3) · [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=4)

- Followed the two previews at 1,027.75 and 1,038.75 ms, then their replacements at 2,031.75 and 2,042.75 ms. A second reviewer could follow both beds and saw the empty interval between loads. A reel edge briefly showed above the right rail during the upward stroke. Aligned the upper mask to the sloping sill and rechecked that pose on desktop and phone.
- On goal three, confirmed the unwired starter had no S3 writes. Loaded the private A and B fibers in an isolated playtest save and saw masters arrive at 4,030 and 4,036.5 ms after the public outage. On Eclipse relay, checked reserved writes at 108–120 and 316–328 ms and the replacement on the second lane at 824–836 ms. Admission, reservation and commit still use the shared measurements.
- Checked rewind and reduced motion at 390 × 844 and after resizing to 430 × 915 at DPR 2.625. The right corner of the floor is tight at 390 px. Both S3 windows fit at 430 px. The gallery drew 5,121 combinations, all atlas poses passed the reverse-order bake, and all 62 tests, the type check and the production build passed.

## 2026-12-18 · Band a carton on the export Pod

The export Pod uses a recessed lift, two guided jaws and a single ivory strap coil. The rear jaw leads as the coil feeds. The front jaw retracts first so the carton can descend into the same well. [30 fps floor replay](recordings/export-pod-bander.mp4) · [Export Pod poses](http://localhost:5173/gallery#works-pod-video) · [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- Followed the 1,004–3,004 ms and 2,004–4,004 ms reservations on Launch screenings goals two and three. Checked the raised carton, closed jaws, empty well, rewind, and reduced motion at 430 × 915 after riding the stroke on a 390 × 844 phone at DPR 2.625. A reviewer could follow the carton through contact and release. The first dark coil blended into the rear readers. The final ivory coil stays distinct on both displays.
- At goal three's original cutoff the last export was still four milliseconds short of completion. Set **Start worker** to **Always** on the live floor and watched that export finish at 18,008 ms. The two replays use the same lift and tools. The separate Pod deck remains unplayed.
- Compared the layered jaws against the assembled model at all eleven openings and verified the atlas in reverse draw order. The gallery sweep drew 5,081 combinations. All 61 tests, the type check and the production build passed.

## 2026-12-18 · Hand queued reels to the fiber

RabbitMQ lowers waiting loads through the gate before their light leaves the jack. The gate and cable sample the same recorded crossing. The reel color stays with the payload on the rail, as light in the jacket, and as cargo rising on the worker's lift. [30 fps floor replay](recordings/broker-film-pickup.mp4) · [RabbitMQ poses](http://localhost:5173/gallery#works-broker) · [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- Scrubbed the first direct dispatch at 1,000–1,004 ms and the three queued films at 7,000–7,004 ms on goals two and three. The direct dispatch left the rail empty. The queued batch cleared its gates at 7,001.92 ms, then the orange signal reached the rack at 7,004 ms. The lift started after arrival. Rewound across the gate and checked reduced motion after resizing from 390 × 844 to 430 × 915 at DPR 2.625. A reviewer followed the three reels with labels hidden and saw no duplicate. On phone the signal briefly passes under a crossing cable.
- Checked the waiting carton at 6,000–6,004 ms, the Spot retry at 12,000–12,004 ms, and the two outbound pickups from RabbitMQ in [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) at 1,008–1,012 ms. The shared release rule keeps each measured arrival unchanged. Cutting a live cable mid-pickup remains unplayed.
- The gallery sweep drew 5,081 combinations. All 61 tests, the type check and the production build passed.

## 2026-12-18 · Follow the film master into the booth

The film shuttle starts its descent slowly as the gate retracts, then drops through the well. The return signal uses the mint proof stripe from the finished reel. At delivery, the booth's short lead lights at its receiving end while the cassette opens. The master rises between the spools and seats before the picture starts. [30 fps floor replay](recordings/film-master-handoff.mp4) · [Booth poses](http://localhost:5173/gallery#works-projector) · [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- Followed the 5,504 ms batch on Launch screenings goals two and three, including samples at the exact delivery and 58 and 88 screen milliseconds later. The return has the same recorded departure and arrival. The light on the short receiving lead fades in place. Three simultaneous deliveries trigger one loading stroke. Checked desktop and a 390 × 844 phone at DPR 2.625, then resized to 430 × 915 and checked reduced motion. A second reviewer followed the reels down into the Pod beds and up into the booth well. Narrowed the receiving cue to the cable core after the reviewer saw it cover the edges on phone.
- Checked a Spot interruption at 5,000 ms and a successful retry at 16,504 ms. The interrupted batch left the booth dark. The successful batch triggered the same loading sequence. A separate projection room and a single-reel preview on a GPU host remain unplayed.
- The gallery sweep drew 5,081 combinations. All 59 tests, the type check and the production build passed.

## 2026-12-18 · Guide the film Pod's pressure gate

The shared film Pod has two steel guide rails for its pressure gate. The split roller closes above the reel, crosses the bed and retracts on its return. The two spool markers ease into three turns over the recorded reservation and stop at their parked angles. [Watch the playable floor at 30 fps](recordings/film-pod-gate.mp4) · [Gallery poses](http://localhost:5173/gallery#works-film-pod) · [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- Followed all three lifts in the first 1,004–5,504 ms batch on goals two and three. Compared idle, winding and release on desktop and on a 390 × 844 phone at DPR 2.625. Rewound to the working pose and checked the static working pose after resizing to 430 × 915 with reduced motion. The reviewer could follow each lift and gate with labels hidden, though the crossbars partly cover the top of the reels during the scan.
- Switched goal three to Spot on the live floor. A preemption at 5,000 ms cut off the first stroke. The replacement reached the winding pose on the same host at 14,254 ms and the retried batch finished at 16,504 ms. The successful release lowers the reel through the well, but the last part of its route from the host to the next machine is still hard to follow. The rack clears as soon as the completed Pods leave.
- The bake matched all 18 gate poses in reversed draw order. The gallery sweep drew 5,081 combinations, including the shared film Pod. All 58 tests, the type check and the production build passed.

## 2026-12-18 · Clear the screening booth's loading well

Moved the booth one tile farther behind the fiber adapter and gave it a two-by-two steel footing. A short straight lead joins the two units. Its booth-side jack uses the same nickel collar as the other fiber connections. The receiver and public crane keep their original bearing. [Desktop and phone](art/screening-booth-berth.webp) · [Live floor](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- Followed the first master into the well on goals two and three. The reel and the lower lip are both in view while the picture is still dark. The reviewer could follow the lead on both screens. The near support is partly behind the lead at the desktop bearing.
- Tapped the relocated cabinet after Film #3 arrived. The actual hit area followed the new footing on desktop and a 390 × 844 phone at DPR 2.625, and both started the replay near 5,010 ms. Before delivery there was no projection action. Also checked rewind, reduced motion at 430 × 915, and the dark booth at goal one's close. The separate projection room shares the berth code and remains unplayed.
- All 58 tests passed. The type check and production build passed.

## 2026-12-18 · Load the screening booth

The finished master rises in a recessed cassette between the two projector reels. The shutter closes over the master before the first launch frame appears. The red fiber adapter still covers the bottom edge of the well from the desktop camera. A reviewer could follow the master, including the loading pose on a phone. [Watch the live floor](recordings/screening-booth.mp4) · [Screening booth in the gallery](http://localhost:5173/gallery#works-projector)

- Scrubbed Launch screenings goals two and three across the first batch at 5,504 ms. The picture was dark before delivery, the loading pose showed a finished master, and the first picture appeared after the well closed. Three films delivered on one tick started one screening. Checked the dark booth at close on the goal-one starter with no completed films. Rewound to the loading pose, then resized the 390 × 844 phone at DPR 2.625 to 430 × 915 with reduced motion. The still view showed the final picture after delivery.
- Verified all 24 booth poses with reversed mesh order. The gallery sweep rendered 5,081 frame and variant combinations. All 58 tests, the type check and the production build passed. The unused separate projection room and a second film arriving during the loading stroke remain untested.

## 2026-12-18 · Fiber at the worker intake

The incoming load balancer lead now uses the wall contact directly below the red Intake casting on the fixed Node.js worker. The contact comes from the first lane's position on the shared platform. Other connections use their own sockets. The same route ends on the same physical contact across screen sizes. [Desktop and phone](art/worker-intake.webp) · [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) · [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1)

- Compared the idle floor, the 8 ms arrivals in Shuttle pickup and the 208 ms arrival and return in Missing receipt on desktop and on a 390 × 844 phone at DPR 2.625. Rechecked after resizing to 430 × 915 and sampling reduced motion. The reviewer followed both cables to the red hatches with the labels hidden. In Missing receipt the PostgreSQL leads remain separate. In portrait the lower row needs a longer bend around the neighboring worker.
- Disconnected Node.js A from the load balancer with the Fiber tool and then used Undo on both displays. The entire lead disappeared while disconnected, and came back to the same contact after Undo. The render contract also checks that two leads on the same wall keep distinct endpoints. All 57 tests, the type check and the production build passed.

## 2026-12-18 · From the load balancer to the fiber

[Watch both pickups at 30 fps](recordings/gate-fiber-handoff.mp4) · [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) · [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1)

- A recorded outgoing hop now has two visual sections. The load crosses the NGINX belt and drops through the exit shutter. Light then travels from the wall jack along the cable. The first paired pickups in Shuttle pickup depart at 4 ms and reach both servers at 8 ms. The shutters hand off at 5.68 ms within that same crossing. Missing receipt displays the same sequence for the 204–208 ms forward leg and the 212–216 ms return. A rejected slip with no recorded outgoing hop keeps its local rebound.
- Scrubbed before and after release on desktop and on a 390 × 844 phone at DPR 2.625. Rechecked at 430 × 915 with reduced motion. With labels hidden, a second reviewer could follow both loads below the shutter before the pulses advanced. The lower signal reached its inlet. The upper Node.js jack still sits apart from its hatch. Connecting those two anchors is open.
- The renderer maps interruption onto the same path as a complete crossing. A regression test cuts the leg while its load is in the housing and rewinds to confirm that the lift resumes at its original position. Mid-hop cuts were checked in the render contract. A live gate cable cut remains unverified. All 56 tests, the type check and the production build passed.

## 2026-12-18 · Cargo through the load balancer

The NGINX model now has four inset steel shutters, with one at each end of each belt. A shutter retracts before the lift brings a load above the floor. The belt takes the load once it reaches the rollers. A refused slip holds briefly at the closed valve and returns through the same well. The desk tiers use the same model and move the inlet shutters with aggregate pressure. [Service gate](http://localhost:5173/gallery#works-gate) · [Workshop tiers](http://localhost:5173/gallery#desk-nginx)

- Scrubbed the recorded first pair of pickups in Shuttle pickup and the request and reply in Missing receipt. Checked idle, moving and parked frames at 1366 × 850 and 390 × 844, at DPR 2.625 on phone. Rechecked after resizing to 430 × 915 with reduced motion. Sampled the refusal and split poses in the gallery. The publishing workshop showed the revised inlet on both displays while the import measured 70.59 percent within 200 ms. [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) · [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1)
- With the labels hidden, a reviewer followed the two loads separately across the beds and into their wells. The outgoing light was already on the cable while the loads were still on the beds. The upstairs server's jack also appears a tile away from its inlet. The gate has no separate service time. A single continuous handoff from gate to cable to server remains open. A live refused or split run remains unverified.
- The bake compared each pose in both draw orders and reproduced the shipped gate atlas. All 53 shared tests, the type check and the production build passed.

## 2026-12-18 · Follow a fiber to its panel

[Watch a measured read at 30 fps](recordings/fabric-panel.mp4) · [Five servers](art/fabric-panel.png) · [Large installation](art/fabric-banks.png) · [Inspect a panel](http://localhost:5173/gallery#works-fabric) · [Try the repair](http://localhost:5173/campaign?chapter=sky-prints&goal=1)

Can someone trace a server to its panel without mistaking a crossing for a port? With labels hidden, a reviewer could follow the six individual leads into each panel on the large installation. They flagged a bend over a brass junction. The router now reserves the trunk centreline and leaves clearance at overpasses. Straight sleeves share the same native raster along individual leads and six-lane runs. The two-tile cabinets carry the existing Pod head, RAM shutter and lift. A four-tile pitch leaves an aisle between them. At minimum zoom the 138-host installation needs panning.

- **Sky prints.** On desktop and a 390 × 844 phone at DPR 2.625, fill the missing trunk, place a renderer beside the fabric, then link it to the service panel. It stayed offline until the Fiber action. Removing the panel took both hosts offline. Undo and reload brought both back. This build delivered all 280 opens for 2.6 credits. Repeating a patch unplugs it. A full panel took 11 leads and refused a twelfth. A legacy adjacency save migrated with its connected API. All seven direct-entry plans validated. Arbitrary old player-built tangles remain untested.
- **Evidence.** Without the repair the API cannot reach the network, so the write gets no receipt and all 280 opens miss. The repaired single API returns one receipt and 280 correct replies for 1.8 credits. The 8- and 10-position paths carried byte-identical measured leg sequences. Reversing and renaming the course left the checks unchanged. Raising the required percentage to 101 changed the comparison against the same 100% result. The shared layout graph supplies reachable hosts to the existing service line. No extra time, bandwidth or rent is assigned to cable length or panels.
- **Eclipse relay.** Fit Fabric to RabbitMQ A. The seven linked encoders shared a panel. Wiring FFmpeg B2 through it gave eight after reload on both displays. The phone run exposed a disabled target intercepting taps. Cleared its hit area and shortened crowded worker labels, then repeated the operation and removed the panel. A 14-peer check produced 12 distinct sockets including the uplink. Eleven branches used the panel and three kept direct fibers.
- **Replay and registration.** Inspected Shuttle pickup, Twelve different kits, Launch screenings and Sky prints on desktop and phone. In Twelve different kits the compact route around a label went from ten elbows to two. Scrubbed the Sky prints trace through both directions, resized and sampled reduced motion. The mobile canvas drew at one physical pixel per art pixel with smoothing disabled. The gallery sweep rendered all 5,073 poses and variants without a blank sample. The panel and cabinet bake passed reverse-order verification.

## 2026-12-17 · A crane on one steel beam

[Watch the read and return at 30 fps](recordings/crane-fiber.mp4) · [Inspect the crane](http://localhost:5173/gallery#works-fiber) · [Play Twelve different kits](http://localhost:5173/campaign?chapter=catalog&goal=1)

- Replaced the shed, belts, lift and loose cases with a narrow beam, the revolving crane and a 2×2 adapter. Real cable events light the feeder across the beam. The adapter and cab cover the internal runs. The first read crosses at 0–4 ms and the reply returns at 49–53 ms. A reviewer could follow the incoming pulse with labels off but found the turn at the cab easy to miss. Brightened the short link and added collars. The green return travels down the other strand near the end of the recording.
- Each of nine poses carries its own straight drop. The bake compares every jacket column on both sides of the join and checks the sampled optical paths. The desk still applied the retired pedestal's 16 px rise. Corrected the seating, shadow and front plug on Moonrise Publishing. The open lesson card can still cover the tip of the boom there. On the service floor both cabin and adapter selected the dock. Space above the former shed selected neither.
- Checked Rocket kit service, The launch uplink, Twelve different kits, Launch screenings, The blueprint depot and Sky prints goals two and five at 1366 × 850 and 390 × 844, DPR 2.625 on phone. Rewound the read and resized to 1140 × 775 and 430 × 915 with reduced motion. The phone retained two physical pixels per art pixel at the beam and strands. Confirmed four refused sends on the initial uplink and the separate screen on Launch screenings. Regional yard interaction and mid-flight cable cuts remain untested this pass.
- One disk lane met 3 of 12 deadlines. With a second lane the 28 ms read started immediately and 12 of 12 met the deadline at 14 credits. Renaming, reordering and changing just the grading targets preserved all 71, 70, 60 and 134 marks across the four comparison runs. The simulation and balance were unchanged. All 4,455 gallery samples drew pixels. All 53 tests, the type check, production build and modem bake verification passed.

## 2026-12-17 · Keep packages off the connectors

[Watch one complete read at 30 fps](recordings/inside-the-cabinet.mp4) · [Dark archive](http://localhost:5173/campaign?chapter=sky-prints&goal=5) · [Twelve different kits](http://localhost:5173/campaign?chapter=catalog&goal=1)

- A reviewer watching without labels saw a second carton outside the shed while the returned part came through the door. Two storage queues appeared to balance on the cables. Removed the loose carton and stack from the shared floor. Checked the rejected return at 77 ms in The public parts desk and the wrong counter at 46 ms in Two counters. The shed still operates its reader and rolls out the actual delivery.
- The vault and cache now open amber shutters for queued requests. Compared the record store in Two fits in common and Ninety flights, the Redis burst at 13 ms in Twenty different kits and PostgreSQL with one and two drives. The first disk read ran from 13 to 45 ms. The next request waited at 28 ms with one lane or entered the second drawer immediately with two. One lane delivered three of twelve kits on time. Two delivered all twelve for 14 credits. Four also delivered twelve but cost 20. The same reservations, queue waits, optical travel and lease rules ran throughout. Renaming and reordering the boards and changing only grading limits preserved the 71, 70 and 60 marks respectively and all 134 marks in the simultaneous burst.
- In Dark archive #1, service started at 2,004 ms. The host raised the request through a hatch and lowered it before the SQL call. The archive retained one blue drawing, lowered a copy and returned the signal through the API. Delivery took 60.7 ms. The reviewer recognized the ticket and fins after the change and saw no unsupported cargo. The immediate API relay was hard to follow. In goal two a queued print at 2,008 ms showed no second box. See [remaining cases](art-service-review.md#from-cable-to-cabinet).
- Checked the desktop at 1,366 × 850 and 1,140 × 775 and the phone at 390 × 844 and 430 × 915 with DPR 2.625. Rewound the read and inspected reduced motion after resize. Both phone crops kept square two-pixel blocks across the cabinet and compact host. Verified the vault bake and sampled 4,498 gallery states. All 53 tests and the production build passed. Removed a leftover unused Shipyard input after its control was retired. The type check found no errors and one reactivity warning in the concurrent LaunchGrid work.

## 2026-12-17 · Does a Kafka read consume the receipt?

[Watch the nozzle edit and recovery](recordings/kafka-replay.mp4) · [Inspect the reader](http://localhost:5173/gallery#works-log) · [Play A changed nozzle](http://localhost:5173/tutorial?lesson=kits/indexes/1)

- With labels hidden, a second reviewer could see the papers but could not tell a pickup from expiry. After the rebuild they could follow a lifted copy and the red knife. Skipping still looked like a fault, so the skip latch now turns into an amber chevron. The clip cuts between three intervals of normal playback at 30 fps. The original stays under the reader as the nozzle crosses the fiber and rides into the press.
- At 8,000 ms the first receipt expired. Starting at the tail skipped the edit and left the pilot without a current blueprint. Resuming from the saved offset sent the v2 nozzle to the indexer by 8,004 ms. The pilot got the current drawing in 20 ms.
- In [The same cone twice](http://localhost:5173/campaign?chapter=indexes&goal=2) both entries expired with short retention. With 20 seconds of retention both copies crossed at 13,000–13,004 ms. The waiting cone initially sat on the cable. It now waits behind the press lip while the first rides through the die. Checking for changes kept one write and delivered in 20 ms. Writing every event spent two writes. The knowledge assistant also went from ten to twelve correct answers when it resumed at the saved offset. Retention, offsets, worker reservations and duplicate checks all use the existing rules. Renaming, reordering and adjusting grading thresholds preserved the recorded work.
- Checked a 1,366 × 850 desktop and a 390 × 844 phone at DPR 2.625, then resized to 1,140 × 775 and 430 × 915. Rewound across the pickup and sought with reduced motion. Both phone crops kept two physical pixels per art pixel on each axis at the reader. Checked the workshop cabinet on both screens, verified the log and construction bakes and sampled 4,432 gallery poses and variants. All 53 tests and the production build passed. The type check reported three reactivity warnings in the concurrent FleetPlan edit and no errors. See [visibility limits](art-service-review.md#kafka-and-the-indexer).

## 2026-12-17 · What did Elasticsearch find?

[Watch four overlapping lookups](recordings/index-reader.mp4) · [Inspect the reader](http://localhost:5173/gallery#works-search) · [Play Access before reuse](http://localhost:5173/tutorial?lesson=kits/knowledge-assistant/2)

- A reviewer watching without labels saw the magnifier move but could not identify the target or the result. The new microfilm cabinet raises a slip, scans it and exchanges it for the actual indexed part under the shutter. The reviewer could then distinguish the concurrent loads. The blue fin blended into the scan, so the optical line now uses amber. Each returning part lights its own contact in the same hue as its fiber pulse. In the final replay the reviewer could distinguish the fin and match the cone’s red contact to the departing pulse.
- The cone, fin, nozzle and capsule occupied four wells together at 442 ms. The cone reply crossed at 452–456 ms. The other reads continued uninterrupted. Failing to read the Kafka edit left the nozzle at v1. The missing edit lights a stop without throwing a phantom box out of the index.
- The starter answered eight of twelve correctly. Checking membership before reuse and evicting edited answers raised that to ten. Skipping the log entry at 2,400 ms still returned v1 at 3,679 ms. Resuming at the bookmark applied v2 at 2,404 ms, kept the same reply time and answered all twelve correctly. Both screens agreed. Reordering and renaming the lesson or changing only grading thresholds preserved the 73 starter marks and 75 marks in each edited run. Access checks, cache lifetime, retained log delivery, lookup time and scoring stayed in the existing engine.
- Checked the Tutorial and [Enterprise knowledge assistant](http://localhost:5173/workshops/staff/knowledge-assistant?workload=knowledge-assistant-incident) at 1,366 × 850 and 390 × 844, including DPR 2.625. Rewound across the edit and repeated the lookup with reduced motion after resizing. The phone kept square two-pixel blocks over the lens, lift and deck at 390 and 430 CSS pixels wide. The assembly and reader bakes, 4,280 gallery samples, 53 tests, check and production build passed. See [the remaining limits](art-service-review.md#elasticsearch-optical-reader).

## 2026-12-17 · Two loads through NGINX

[Watch the first two pickups](recordings/nginx-twin.mp4) · [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) · [Valve poses](http://localhost:5173/gallery#works-gate)

- With labels hidden a second reviewer saw one tank become two. The floor used the last decision for both departures. At 4 ms the broker has already sent tanks 1 and 2. Both now ride separate keepers before workers A and B take them at 8 ms. At 1,012–1,016 ms the second pair follows. The recording cuts over the intervening service time. The reviewer could follow both loads and the refusal after the change. The rear cable still passes behind the sign.
- The starter missed all seven nozzle deadlines. Giving the first two turns to nozzles delivered all seven on time and met the five-tank target. [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1) showed the return on the same bed at 214 ms and the other bed at 814 ms. The ledger crash at 1,216 ms left five of six orders settled once. Renaming and renumbering the shifts or changing only targets preserved all 72 dispatch marks and 44 receipt marks. Routing, queue turns, worker slots, cable times and grading are unchanged.
- On [Public market](http://localhost:5173/campaign?chapter=public-market&goal=2) the slip went through at 6 ms, came back at 30 ms, rebounded against the closed stop at 51 ms and crossed again at 96 ms. Both screens reported six correct deliveries of eight. Checked 1,366 × 850 and 390 × 844 at DPR 2.625, rewind, reduced motion and resize. The phone kept intact 2 × 2 physical pixels over both beds through the resize to 430 × 915.
- All 4,166 gallery samples rendered. The gate and assembly sheet checks, 53 tests, type check and production build passed against the same gameplay snapshot. All 53 tests passed again during concurrent uplink edits. That separate type check flagged unfinished uplink props in PalletWorks.svelte. See the [workshop comparison](art-service-review.md#nginx-twin-valve).

## 2026-12-17 · From the fiber collar to the punch

[Watch the first tank handoff at 30 fps](recordings/node-hoist.mp4) · [Inspect the worker](http://localhost:5173/gallery#works-processor) · [Follow the jack](http://localhost:5173/gallery#works-jack) · [Play Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1)

- A reviewer could follow the tank but lost the signal at the wall and thought the exit looked abrupt. In the revised replay the reviewer picked out the cyan arrival and blue press. The rear connection on the second worker stays behind the chassis. Both hatches now raise an illuminated keeper when they unlock.
- The cable and its front plug now share the measured arrival tint and fade. The contact mask comes from the same 3D connector as the jacket. The fixed Node.js well opens two shutters, lifts the load, grips it and rolls it onto the bed. The shared punch follows the load on twin guides. Its pressure needle follows the stroke. The outlet lowers the tray behind the stationary lip in single-pixel increments.
- At 8 ms the first tank reached worker A. It came up through the left shaft, stopped under the punch, then sank on the right before completing at 1,008 ms. The tank-only turns served zero urgent nozzles on time. Changing the first two turns to nozzles served seven, including nozzle 9 on the second pickup. Both screens gave the same results. In [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1) the first service ended at 1,208 ms, the insert failed at 1,216 ms and five orders settled once.
- The existing broker, service slots, flight timestamps and ledger rules own the outcomes. Renaming and renumbering the shifts or changing only grading thresholds preserved all 72 dispatch marks and 44 receipt marks. Checked rewind, reduced motion and resize at 1,366 × 850 and 390 × 844 with DPR 2.625. The phone kept two physical pixels per art pixel on both axes at the press and deck, including after resizing to 430 × 915. Crowded banks and simultaneous arrivals on both sides of a switch need another review.
- Catalog launch used the same punch between the fiber and PostgreSQL. The platform sheet verification, all 53 tests, type check and 4,056 gallery samples passed. The integrated build including the ownership board passed. A later concurrent build lost its generated server manifest, so I rebuilt the final files successfully in an isolated copy.

## 2026-12-17 · Did the customer lose a reply or did the agent lose a log?

[Watch the restart at 30 fps](recordings/telemetry.mp4) · [Inspect the chart recorder](http://localhost:5173/gallery#works-telemetry) · [Play A missing second](http://localhost:5173/campaign?chapter=launch-screenings&goal=5)

- The telescope looked idle between sampled inspections. The chart now follows all confirmed prints. A twin-reel host printer and a single-reel sidecar advance on their own slot’s writes. With logging off the chart stays covered. The first missed reply drops a red shutter while the service continues working.
- A reviewer watching without labels saw the restart and recovery but found the printer swap abrupt. The stopped cassette now stays seated while an amber lamp rises from its hub. Moving the rear rails behind the cassette restored 47 obscured pixels on the running agent at 8,200 ms.
- The shared agent restarted from 9,000 to 10,000 ms. All 3,400 replies arrived on time, but only 3,200 logs reached the 3,350 target. Seven slots with sidecars logged 3,400. Both runs shipped ten kits. Renaming, reordering and changing the threshold left measured work unchanged. No scheduling or scoring changes.
- Checked Off, startup, writing, restart, recovery, rewind and reduced motion on desktop and phone, including resize. The 390 × 844 phone at DPR 2.625 kept two physical pixels per art pixel at the host and scope. Desktop used one. Both sheets rebaked identically. All 3,996 gallery samples drew.
- All 53 tests passed. Check and build passed before the final rim edit. During the last pass an unrelated ownership board import was in transition, so the browser isolated that unused board for the final Campaign replay. Recheck the integrated build after that edit lands. Simultaneous mixed log outcomes at one timestamp remain untested.

## 2026-12-17 · What did the clock release?

[Watch the five-second order at 30 fps](recordings/cron-startup.mp4) · [See the repaired controller base](art/launch-controller.webp) · [Play First flight](http://localhost:5173/tutorial?lesson=cron-jobs/1) · [Play Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- The Campaign clock stayed parked because it only looked for direct reads. The shared dial now uses the recorded read dispatches or increases in cumulative worker orders. A punched card rises between guides, then disappears between rollers at release. An empty timer and an always-on worker leave the hand at six.
- With labels hidden, a reviewer followed the tutorial card into the slot and the light toward Node.js. The scheduled worker was harder to identify. A spring-loaded amber lamp now rises on a newly occupied host slot during startup. The lamp follows that Pod across unrelated placement updates. It cannot start from the clock alone. At 5 s the export slot lit on Node.js, the worker became ready at 6 s and the separate queue supplied the job. This adds no traffic to the controller.
- [Launch control](http://localhost:5173/campaign?chapter=launch-control&goal=1) had a rectangular hole under the request dies. The Node.js pad assumed a program would supply the base even when fitted with a controller. Restored the shared four-tile plate and seated the motor on its rear row. The front edge of the skid also registers the pointer target.
- First flight initially served zero current pickups. The first snapshot at 8 ms preceded the 100 ms edit. Setting the first release to 150 ms moved the snapshot to 158 ms and the Redis copy to 478 ms, before the 554 ms pickup. All four passed on desktop and phone. The shared schedule, cable, worker and storage rules stayed unchanged. Renaming and renumbering the board or changing the target preserved all 32 marks.
- Checked startup, ready, idle, replay rewind, resize and reduced motion. The 1366 × 850 view used one physical pixel per art pixel. At 390 × 844 and DPR 2.625 the clock, controller and host samples had two-pixel edges on both axes with smoothing off. Both sheet verification runs, 52 tests, type checks and the production build passed. All 3,974 gallery samples painted. The startup lamp during a delayed placement and the open rack on a phone still need visual review.

## 2026-12-17 · Which RabbitMQ gate took the order?

[Watch the two live queue excerpts at 30 fps](recordings/rabbit-queue.mp4) · [Inspect the assembled queue](http://localhost:5173/gallery#works-broker) · [Play Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1)

- The rail used to draw arrivals in the order of their final bays. On the approach this hid the leading load behind the next one. The shared renderer now orders the loads and their selection targets by their current positions. It holds the next lift below the rim until there is room, eases the carriers in and out, and follows the actual drop of a carton or a tall reel.
- With labels hidden, a reviewer could count three reels but lost the purple carton against the nearest reel. The aperture now stays fixed as the case falls behind a dark edge. A small mint lamp on the guard identifies each open gate. In [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3), delivery 416 waited from 4,000 to 6,000 ms and reached the worker at 6,004 ms. At 6,019–6,022 ms the last strip of the carton sank out of view. All three reels left together at 7,000 ms. The recording cuts from the first arrivals to the two pickups. Adjacent reel rims still touch.
- In Shuttle pickup the original tank turns delivered zero nozzles on time. Reserving the first two turns for nozzles delivered all seven in time and passed the tank promise. The rules for queue selection, worker occupancy, crossings and deadlines stayed unchanged. The screening starter delivered nine of ten kits on both screens. Renaming and renumbering that board or changing only the service target preserved all 151 marks.
- Checked idle, loaded, pickup, rewind, resized and reduced-motion views at 1366 × 850 and 390 × 844 with phone DPR 2.625. Also checked the Spot outage and recovery. Both canvases disabled smoothing. Desktop used one physical pixel and sampled phone edges stayed on the same two-pixel grid on both axes. Stacked queues and pointer selection by touch remain unverified. All 52 tests, type checks and production build passed. All 3,944 gallery samples painted.

## 2026-12-17 · A carton, three readers and the film lift

[Watch two replay excerpts at 30 fps](recordings/launch-pod-handoffs.mp4) · [See the live bench](art/launch-pod-handoffs.webp) · [Play Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=3)

- The separate Pod view crowded the controller against the queue. On the shared service floor the application host inherited an open platform shadow with a rectangular hole. A compact rack now uses the same pedestal and jack geometry as the render host. The monitor sits behind the public loading bay throughout the run.
- A reviewer following the work without labels could count all three loaded printers but mistook the front carton and rear ticket for one stack. A nine-pixel riser separates the rows. The slot target, transfer lift and gallery use the raised sockets. Reels now have dark film between the flanges and a contact outline. In a packed queue the rear edges are still partly occluded. The busiest reader strokes can complete between display samples.
- The recording cuts from the film run at 4.1–7.1 s to the final export at 17.7–20 s. Kit 10 waited 2,000 ms, crossed the link in 4 ms and started work at 18,004 ms. The 2,000 ms reservation missed closing by 4 ms. Changing **Start worker** from **5 s** to **Always** delivered the last kit at 18,008 ms and all ten orders passed. The shared queue, worker, cable and deadline rules were unchanged. Renaming and renumbering the board or changing only the service target preserved all 151 marks.
- Checked the shallow 850 × 480 view, resized to 1280 × 720 and inspected the 1366 × 850 service floor. In [A cheaper screening](http://localhost:5173/campaign?chapter=launch-screenings&goal=4), Spot had three assignments at 4.1 s, went offline by 6.2 s, was booting at 9.3 s and had three assignments at 14.2 s. Rewound to 4.1 s and checked reduced motion. The 390 × 844 phone at DPR 2.625 used two physical pixels per art pixel on both axes. Desktop used one. Both had smoothing off. The orders panel still takes a scroll on short screens.

## 2026-12-17 · One Node.js application platform

[Watch the dispatch fork at 30 fps](recordings/node-service-platform.mp4) · [Inspect the receipt workers](art/node-platform.webp) · [Compare configurations](http://localhost:5173/gallery#works-platform)

- The independent reviewer recognized all three servers without labels. Empty crosses competed with the cargo and suggested an editable socket. Fixed services now cover them with the same grilles as the CPU bank. The chamber takes the measured load below its front lip. The cable end is still hard to follow to the far chamber. Review that transition and crowded banks with more than two simultaneous jobs.
- In [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1), Node.js A accepted work at 8 ms and finished at 1008 ms. The broker's initial turns sent zero nozzles on time. Two nozzle turns followed by a tank delivered all seven nozzles and five tanks. Renaming and renumbering the board or raising the nozzle target to eight left the event journal unchanged. The shared queue, routing, slots and deadlines still own the result.
- In [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1), the worker began at 208 ms. The early acknowledgement did not protect the first order from a crash before insert. Five of six settled once. The application inspector links to each distinct operation's first example. Examples can belong to different orders.
- Compared idle, processing, backward seek and missed targets at 1366×850 and 390×844, then resized the phone to 430×915 at DPR 2.625. Checked the platform between public fiber and PostgreSQL in [Catalog launch](http://localhost:5173/workshops/new-grad/catalog) and the old desk bookmark in the phone gallery. A dedicated server outage and recovery across every installation remain open.
- The Everything Floor is disabled in this release. In an isolated test copy I enabled the standalone route, checked the live GPU floor and compared the projected footprints of 34 Node.js platforms against all 198 machines. None overlapped. The release settings in the shared workspace stayed unchanged.

## 2026-12-17 · Can the player read the roof without captions?

On [The night shift](http://localhost:5173/campaign?chapter=kit-service&goal=1), a second reviewer found Call and Filter easy to confuse with labels off. Keep **Labels** available for the rack and floor together. The rack uses the same machine thumbnails. Hover, keyboard focus or a long press explains each one. A tap selects a tool.

At 1280×800 and 390×844, DPR 1.25, the starter saved Rae’s nozzle but sent two empty tickets straight to Reply. One of three passed. Sending the Filter’s empty output toward Call delivered both copies, filling three slots. Targets showed the previous and current readings together. A long press on Call showed its explanation without selecting it. The next tap selected it. This pass covered the UI, not a full audit of machine motion or every installation.

## 2026-12-17 · Can you follow the fork to both servers?

[Compare the old and new installations](art/node-balancer.webp) · [Watch the fork at 30 fps](recordings/node-balancer.mp4) · [Play Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) · [Inspect Cron](art/cron-timer.webp)

- **Routing.** RabbitMQ chooses the next job. The placeable NGINX load balancer picks a free connected Node.js server. Round robin advances only on an assignment. A first and B first give preference to one server. The shared worker slots own that choice. The batch application records both 4 ms crossings and sends receipt confirmations back over the same links.
- **Deadlines.** The former instantaneous pickup made the 2, 6 and 8 second cutoffs impossible after wiring. Dispatch and the first two fulfillment orders allow 100 ms more per deadline. The starter delivered zero timely nozzles. Two nozzle turns followed by a tank delivered seven nozzles and five tanks. Only one of eight patterns qualified. The 12 regular and rocket variants of dispatch, fulfillment and receipts all have qualifying builds. Renaming and renumbering the order or requiring eight nozzles left its measured events unchanged.
- **Placement.** Removed the gate, moved its ghost 48 native pixels right, reconnected all three fibers and completed the tutorial. Reload restored the moved gate. Old queue settings acquired the new cables and the round robin setting. Rechecking a passing and failing legacy build kept only the earned win.
- **Sightlines.** The independent review could trace the fork with names hidden. On a phone resized from 390×844 to 430×915 at DPR 2.625 the Resume prompt obscured the left server. Including the controls in the camera fit kept it clear at both sizes. Check unusually wide custom layouts and reduced motion across mixed traffic in a future pass.
- **Timer.** The two Cron clocks share a 2×2 base with billing. The sweep uses the recorded dispatches. The small strip lights during the outgoing hop. An empty timer parks at six. Checked the tutorial and Split departures on desktop and phone, including a backward seek. The reviewer identified the running and parked clocks with names hidden.

## 2026-12-17 · How much floor does a machine need?

[Compare the old and new dispatch floors](art/dispatch-deck.webp) · [Watch a pickup at 30 fps](recordings/dispatch-deck.mp4) · [Inspect the two Cron terminals](art/instrument-plate.webp)

- **Footprints.** The billing terminal, Cron and standalone OpenTelemetry collector now fit the same 2×2 plinth as a task bench. A queue or vault retains its 3×3 working base. Node.js and Celery retain their 4×4 service platforms. An open program uses the actual row and column counts. The SQLite drawer has its own 1×1 support. The warehouse extends the dock by one row behind its 3×3 loading position.
- **Edges and sightlines.** Compared the dispatch tutorial, Cron, the kit, the blueprint depot, launch replays, launch screenings, Moonshot and Fleet contract. The floor follows banks and cable runs. An independent review with labels hidden spotted the briefing covering the boom and the quill over open space. Checked both fixes on the kit floor. At 430 pixels wide a cable elbow still took the dispatch deck beyond the left edge. Giving the bend room for a tile brought it back inside. The film screening bench now leaves both host controls and the full base of the controller in view.
- **Registration.** Verified the PostgreSQL ghost at x = 867, moved it to x = 819, placed and reloaded. The installed plate stayed on the selected tiles. Older half-step offsets snap to whole lots and use the existing home fallback when clearance fails. Checked replay on 1366×850 and 390×844 resized to 430×915 at DPR 2.625. The phone rendered two physical pixels per art pixel. Small conveyors remain easiest to read using Zoom on the crowded film roof. The full set of custom saved placements and extreme ultrawide layouts is untested.
- **Outcome.** Rae still receives 1/3 correct on the direct empty route and 3/3 through storage. Renaming or renumbering the kit, then moving the required count to four, left the measured events and program steps unchanged. Only the renderer, placement and cable geometry changed.

## 2026-12-17 · Can a single warehouse lane handle a burst?

[Watch the nozzle round trip at 30 fps](recordings/freight-shed.mp4) · [Inspect the doorway](art/freight-shed.webp) · [Try Twenty empty trays](http://localhost:5173/campaign?chapter=kit-service&goal=4)

- **Handoff.** The six-place loading bed is gone. A reversible belt carries one shipment under a rolling shutter. The public signal follows the measured flight through the crane, sight glass and cable. With labels hidden, a second reviewer followed the return by the reversed chevrons and the reader lamps. A pale rim blended into the transom at 2 ms. A darker underside now separates them. Added a guide below the optional send adapter.
- **Volume.** At 250 ms the fourth kit run showed 20 outstanding calls. The depot delivered a case marked 3 with all three parts in the inspector. A synthetic replay of 47 simultaneous calls with 27 parts each drained in reverse order and restored the count on rewind. Stepping through the first seven calls showed seven. The separate refusal catch displays up to six examples and a total, including a selected refusal from later in the burst. Real sender reservations, deadlines and refusals still come from the shared engine.
- **Evidence.** In Rae’s first run the direct empty reply still gave 1/3 and the storage route gave 3/3. Changing the card name, number or target left the marks and program steps unchanged. Checked the kit and sender at 1366×850 and 390×844, resizing the phone to 430×915 at DPR 2.625. Two physical pixels covered one art pixel on each phone axis. Checked the idle Shipyard installation and all 3,723 gallery poses and variants. Regional aggregate traffic and every optional attachment combination remain unreviewed.

## 2026-12-17 · Can the player read the roof without color?

[Watch the kit and SQL handoffs at 30 fps](recordings/roof-transfer.mp4) · [Compare color and grayscale](art/roof-transfer.webp) · [Try the pipe workshop](http://localhost:5173/preview/blueprint-library/node)

- **Shape and motion.** With labels hidden, the second reviewer could follow the receipt past the posts, but read the amber sill as a possible extra arrow. Two short tabs now mark the sill. The hood, rotary Filter, press jaws and twin Reply posts have distinct profiles. The send carriage feeds a round Found well or a square Miss well. Small chevrons move with the metal links. The steel roller kit also fits the local SQLite drawer.
- **Handoffs.** Checked the kit save, nozzle, receipt, SQL request and returning rows on their actual floors. A local file uses its drawer. SQL lights the deck channel during the lift strokes and the physical cable during the recorded flight. The first SQL pallet can wait at the seam while the next rises. Across the 36 starting builds, all 1,810 measured socket crossings had a load on both sides and zero snapped pixel displacement between arrival and a millionth of a millisecond before it. This samples the roof coordinates, separate from the service lifts. The smoke test drew all 3,709 gallery poses and variants with visible pixels.
- **Controls and pixels.** Tried interior placement, fitting on the opposite edge, swapping the two wells, dragging a four-tile bent belt and reloading the game. The edge and overlap checks live in the shared grid. Inspected 1366×850 and 1600×1000 desktop runs and 390×844 resized to 430×915 at DPR 2.625. The phone rendered two physical pixels per art pixel on both axes. In each of the four sampled 240×136 roof crops every horizontal and vertical change fell on the same two-pixel lattice, including after resizing. Checked idle, working, failed and replayed views in the kit and depot scenes.
- **Consequences.** Sending empty trays straight to Reply gives Rae 1/3. Sending them through storage gives 3/3. Renaming and renumbering the card or raising the target to four left the marks and route steps unchanged. In the workshop, sending Bo’s found value to No record gives 2/3. Reply restores 3/3 at two reads in both arrival modes. The 4×6 museum desk gets a first miss back in 74 ms against 75 ms. Bo scans at 207 ms so the save and purge can beat his lookup. The same engine found a passing installation for each of 36 goals across eight roof scenarios.
- **Saves and limits.** Older four-column programs refit compatible equipment, query and routing choices to the new starter positions. A converted win has to pass again. Checked one passing and one failing kit migration and all current starter pin round trips. Bespoke old belt paths cannot be preserved exactly. Still to check visually are every high-load combination of overlapping SQL returns, pressure on both wells and interrupted service during a lift.

## 2026-12-17 · Which drawing is on the lift?

[Watch the save and the failover](recordings/postgres-lift.mp4) · [See both shelves](art/postgres-lift.webp) · [Phone reply](art/postgres-reply-phone.webp)

The old Sky prints pedestal and the desk elephant hid the hoist taught in the workshop. Compare the five [gallery views](entity-gallery.md#postgresql) against the same vault. At 6,061 ms the crew has a receipt and A holds orange. B is lifting orange beside its blue original. B switches at 6,090.03 ms. With A offline, #1081 takes 60.7 ms to open orange through B. A second reviewer caught a concurrent read stealing #1’s lift, a selection crossing the shelf and a phone label covering B’s reply. Replayed all three after repair.

Carrying the same equipment through the seven shifts, adding a standby alone left 1,047 misses. Wiring both read programs delivered 2,268/2,268. The 254-host finale delivered 179,100 on desktop and phone after reload. Runs with 7 and 27 cable positions kept the same 4 ms hops and results under renaming and reordered goals. Tightening only the budget changed the grade. The 1366, 390, 320 and 568 px checks found no split pixels in motion or after resize and pause.

Next, follow a refused call at the disk on a dense bank. Check how easily a player distinguishes the short red refusal pin from the queue gauges at minimum zoom.

## 2026-12-17 · Can two crews share one read?

[Play One hot drawing](http://localhost:5173/campaign?chapter=sky-prints&goal=3) · [See the clip in action](recordings/pod-clip.mp4) · [Choices and results](scripts/sky-prints.md#share-a-read-while-it-is-in-flight) · [Full installation](art/pod-clip-fleet.webp)

On two API Pods and two renderers, clipping only the API improved one open from 149.4 to 29 ms but left 592 misses. The renderer clip alone let 466 requests share existing reads. All 756 crews got their drawings. In Dark archive, #2058 waited 12.7 ms for #2055. Counting its own trip, it received orange fins in 51.4 ms, down from 80.1. Both the live template and the journey now show the correct active reader. A version mismatch can go either way. [Crew #432](art/pod-early-revision.webp) wanted blue and got the newer orange revision.

Replayed all seven shifts with and without the clip and reloaded on desktop and phone. At 254 service hosts the clip brought misses down from 1,683 to 338 with the same bill. The camera now moves the score panel clear of the fiber crane when the two instruments fit side by side. Checked all 377 route pairs, then 21 relevant pairs after moving the panel. The gallery drew 3,086 samples. Also rechecked Fleet contract → Moonshot → Sky prints, and Tutorial → [Rae’s local file](art/rae-local-trays.webp). The opening brief identifies SQLite. Three tickets now fit the standard desktop strip.

Next, inspect the lowest bank at minimum zoom with the tools visible. At 1366 × 768 DPR 1 the last row takes a pan to see. Try following one late order through the rental ramp and test whether the player can distinguish waiting for capacity from a cold lookup. Also check the short-phone error view on Rae’s roof.

## 2026-12-17 · First print after a restart

[Play Dark archive](http://localhost:5173/campaign?chapter=sky-prints&goal=5) · [Watch the two reads](recordings/pod-restart.mp4) · [Reproduce the run](scripts/sky-prints.md#watch-a-replacement-warm-up) · [Art review](art-service-review.md#pod-memory-and-recovery)

Previously the last crew arrived before the replacement could do any work. Its trace jumped back to the previous occupant. Demand now lasts 24 s and the budget is 15 credits. A fresh start puts one reserved renderer on A. Carried installations stay intact. Pod 1956 has empty memory beside two warm neighbors. Its first print takes 81.4 ms via A. A local hit takes 38.7 ms. Both crews get orange fins.

With only a standby table, the direct start misses 1,024. Enabling renderer fallback leaves 80, then API fallback delivers 2,268/2,268 at 13.77 credits. The carried four-host build also delivers all at 12.52. On the next shift two different RAM lifetimes on the same 136 hosts give 20,506 misses or zero. The final 254-host build reaches 10,511 completions/s and delivers 177,755/179,438, including after reload.

Repeated all seven shifts on desktop and phone, checked the Fleet contract and Moonshot handoffs and followed the Tutorial into Rae’s kit service. All 377 desktop/phone route pairs agreed on platform and modem use. The shared gallery drew all 3,005 samples. Compact and extended wiring gave the same 1,124 flights at 4 ms per hop.

Next, see if crews waiting for one drawing could share an outstanding read. Compare their deadlines and the SQL queue. At the Tutorial handoff, make the change from a separate PostgreSQL table to local SQLite clear on the first programmable roof.

## 2026-12-17 · Which Pod gave the crew blue fins?

[Play The wrong fins](http://localhost:5173/campaign?chapter=sky-prints&goal=4) · [Watch the 22-second replay](recordings/pod-read.mp4) · [Repeat the experiments](scripts/sky-prints.md#follow-the-pod-that-read-the-drawing)

The trace used to end on the wrong program. Open the caller from the result or tap the marked host. Print #864 took 38.7 ms with both the [8.8 s old blue copy](art/pod-read-blue.webp) and the [489 ms old orange copy](art/pod-read-orange.webp). At 5 s this one crew succeeds but 12 still receive blue. At 1 s all 864 succeed. Give only the API a 30 s copy and 32 opens go stale. The same lookup rule runs on both services and a replacement Pod starts cold.

During the blackout, the old summary pointed at a queue of three. The sampled request never reached a table. Following renderer #2049 and then [the remaining API miss](art/pod-route-remaining.webp) on open #2040 led from 1,016 misses to 80 to zero. The archive, standby and 11.48-credit bill stayed fixed. In Moonshot, [two unused hosts](art/moonshot-vacant.webp) exposed a different problem. Paying for four machines left 978 misses until four Pods could actually serve.

The second reviewer repeated both repairs in landscape. At 320 × 568 the cable gap was hidden under the camera controls. Moving them to the edge made the repair playable by touch. All seven goals and reload matched on phone and desktop. The final 256 machines peaked at 10,511 completions/s. Moving the cable from six to 26 tiles preserved all 1,124 flights and the 4 ms hop. [Artwork coverage](art-service-review.md#inspect-a-pod) · [Viewport checks](viewport-identity-audit.md#shared-platform-and-modem-pass)

Next, follow a replacement Pod and a surviving sibling through the same burst. Can the player tell which worker starts cold before looking at the clock? Also revisit the control caption in Keep three running and the transition from the Tutorial to the first programmable roof.

## 2026-12-17 · One program on many hosts

[Play Dark archive](http://localhost:5173/campaign?chapter=sky-prints&goal=5) · [Watch the template](recordings/pod-template.mp4) · [All seven goals](recordings/sky-prints.mp4) · [Phone](art/pod-template-phone.webp) · [Read routes and results](scripts/sky-prints.md#program-one-service)

A standby preserved the revised fins but 1,016 calls still missed during the outage. Dragging B into the renderer’s fallback left 80 misses. Giving the API its own fallback returned all 2,052. Lifting only the renderer fallback after reload left 936 misses. Undo recovered everyone. The API handles opens. Each print worker owns its cached drawing and chooses a reader on a miss. A reachable stale or empty reader stays authoritative for that call. A synthetic tide-chart workload checked the same rule. Legacy saves retain their installed routes on load. Clearing the floor starts with one reader.

The master uses the common 4 × 4 Node.js platform. An occupied socket previews the fitted program at a fixed 1:8 during editing. A reviewer caught a primary label covering RAM and a mobile zoom step lost to padding. Retested drag, tap, keyboard, cancel, deploy, undo, reload and resize. The [shared fiber](entity-gallery.md) now reaches the actual crew dock on workshop, regional and Campaign floors. The private cable and exposed strands share one 4 ms flight. The regional planner exposes aggregate traffic only. Its arm moves without inventing individual pulses.

Carried the installation through all seven shifts on desktop and phone. The final 127 APIs and 127 renderers delivered 177,755 of 179,438 on time for 401.92 credits. The same 1,124 flights took 4 ms per hop with six or 26 cable steps. Replayed Fleet contract through Moonshot and Sky prints. All 257 pairs with renamed content retained their measurements. A stricter promise changed the verdict alone.

Next, try a second kind of local helper on the marked platform. Test a cold replacement during the burst and watch which Pod loses its copy. Keep shared tables out of the template. Recheck the Control plane caption near the bed with Details enabled. Preview-only studies still contain older crane designs.

## 2026-12-17 · Recognize a service across floors

[Gallery](entity-gallery.md) · [Machine audit](entity-identity-audit.md) · [Pixel measurements](viewport-identity-audit.md) · [Simulation coverage](engine-coverage-audit.md)

On the live platform, a [Node.js crank](art/processor-depot.webp) now carries the programmable platform's raised JS mark in The blueprint depot and The fifth disk. The same press follows hourly closes in Tutorial and Fleet contract. A reviewer spotted the phone hint covering both feed heads. [Moving it to the header](art/press-tutorial.webp) leaves the press visible. The green API cabinet is the same in Moonshot and Sky prints. The desk and regional floors keep whole art pixels at small widths.

[Follow the receipt](recordings/sky-receipt.mp4) inside the copper cable. The copy and acknowledgement share the same sleeve until the fork. Blue and orange encode the actual payload. Read requests carry a neutral address. In The wrong fins, #434 arrives blue in 38.73 ms with a 30 s cache and orange in 80.06 ms with a 1 s cache. Rerouting from six to 26 steps left all 1,124 measured flights unchanged at 4 ms per hop. In Dark archive the original floor missed 1,016 requests. A connected standby served all 2,052. The last shift reloaded at 177,755 of 179,438 on time in both viewports. Replayed the Fleet contract and Moonshot handoffs.

Checked 377 distinct URLs at both sizes, then repeated 12 matched pairs in production. One early timeout passed on retry. The gallery drew 146 entries across 2,930 sampled frames and variants. Checked animation, search, rotation, related equipment, direct links and reload at 1366, 390 and 320 px with DPR 1.25 or 2.625. These are art checks. See the simulation audit for 11 preflight stops and the older labels still coupled to behavior.

Next, follow a service from its editable deck to a host in the large fleet. Inspect the small reader blade, remaining desk aliases, cargo revisions and whether an illustrated transfer could be mistaken for a real request. Check a refusal on the JS pressure flap.

## 2026-12-17 · Two trips leave the same drawer

[Watch the split on the deck](recordings/sky-receipt.mp4) · [Receipt](art/sky-receipt.webp) · [Copy applied](art/sky-applied.webp) · [Replay instructions](scripts/sky-prints.md#does-a-receipt-mean-both-copies-are-safe)

The receipt used to cover the orange fins and end the trace before the standby changed. Follow the two signals leaving PostgreSQL at 6,052.70 ms in **Dark archive**. Rae has her receipt at 6,060.70 ms. B still holds blue until 6,090.03 ms. The standby drawer now takes the copy in one direction. Closing restores the original view. A reviewer caught a slider rounding error that left B blue at the last frame.

On **The broadcast**, a raised red pin with an empty queue led back to 140.2 ms lost at the API. On **Launch screenings**, three assigned Pods can leave all printers idle. With Owned hosts, film #4 starts four milliseconds after the Pods become ready. [Machine observations](art-service-review.md#a-receipt-a-copy-and-a-refusal)

Replayed Fleet contract into Moonshot and Moonshot into Sky prints. Carried Sky’s floor through all seven goals and reloaded the final 127 pairs at 99.06% on desktop and phone. The six-step and 26-step routes still agree across 1,124 flights. Checked paused, moving, zoomed and resized scenes at DPR 1.25, 2 and 2.625, plus trace stepping on short landscape phones.

Next, follow a refusal through a bank that loses power. Check whether the last occupied socket and the first replacement are easy to find at the normal camera scale. On short screens, check how much of the Pod deck stays visible while comparing two pickups.

## 2026-12-17 · Follow Sky’s fins

[Play Sky prints](http://localhost:5173/campaign?chapter=sky-prints&goal=1) · [Watch the 52.5 s run](recordings/sky-prints.mp4) · [Seven measured shifts](scripts/sky-prints.md#playtest) · [Per-sprite observations](art-service-review.md#sky-prints)

- The old separate yard hid both ends of the backend. Follow the real fiber gantry through the service to the table. Straight copper hoses, fitted bends and splitters replace tile-by-tile contacts. Blue and orange pallets show what actually travelled. The stale trace now leads to the cached part instead of an incidental SQL queue.
- The new Staff row follows Moonshot. Verified its first handoff and finished all seven goals, preserving edits and loading the closing checkpoint. Checked 95 starting verdicts and 20 tutorial lessons on both desktop and phone, including the first guided transition. An independent review found that the table label waited for the receipt. The label now changes at commit.
- During motion, pause, zoom, resize and recenter, sampled physical blocks stayed whole at DPR 1.25, 2.625 and 2. Rechecked the small toolbar at 320 × 640 and the rebuilt camera at 812 × 375. A detached API now retains its chassis. The archive remains dim while it reboots.
- Next, separate simultaneous packets at the first splitter without delaying the receipt or the replica. Observe a durable worker handoff next to an ordinary CPU queue. Preserve the owner, part and reply on both traces.

## 2026-12-17 · Grow the shipyard · earlier prototype

[Current Campaign](scripts/sky-prints.md) · [Watch all four prototype contracts](recordings/shipyard.mp4) · [Recorded designs and timing](scripts/shipyard.md) · [Per-part review](art-service-review.md#earlier-shipyard-prototype)

- The original 64 hosts read like one appliance. The new floor lets the player run an API pool and a render pool independently. Two render strokes cleared 13,872 misses. At full scale 240 hosts delivered all 178,950 previews, including a 10,500/s peak. Replayed all four changes through the UI on desktop and phone, including save, reload, clear and undo.
- Fixed the one-second lag on power cuts and an interrupted return that appeared to arrive. A 6-step cable and a 26-step detour carried exactly the same traffic. The red pin records a refusal. Yellow stacks show requests still waiting.
- In Junior [Recovery line](scripts/recovery-line.md), an overloaded writer [refuses the save](art/recovery-line-refused.webp) before the later empty read. The wider writer [holds it in line](art/recovery-line-accepted.webp). Replayed all four goals into Launch archive on four viewport sizes.
- Rechecked the Fleet contract handoff into Moonshot. Forty-eight saturated hosts and sixteen booting hosts agree with inspection at 34 s. In The fifth disk the router now follows all measured legs, including 1,192 sampled crossings in five checks, without inventing a return at closing time.
- Production smoke covered both widths for all 88 campaign goals and all 20 tutorial lessons, including the first handoff. Checked the Shipyard pixel grid in motion, paused, zoomed, rewound and resized at widths 320, 390, 812, 1366 and 1440, including fractional device ratios. No mismatched visible world pixels.
- Next, compare a service queue with a durable job broker on a large build. The player should be able to see when a client is still waiting and when a worker can finish after the response. Keep the two paths distinct.

## 2026-12-17 · Who still has package 17?

[Play Junior practice](http://localhost:5173/campaign?chapter=recover-data&goal=1) · [Watch the handoff](recordings/mounted-disk.mp4) · [Compare the two failures](scripts/recover-data.md) · [Hardware review](art-service-review.md#the-postgresql-writer)

- A PostgreSQL container restart used to look identical to a replacement Pod. Now the numbered writer carries a local spindle or couples to a separate zonal volume. Tap the empty bed at the missed read. The local build recovers 1/2 packages and the volume build recovers 2/2. A save brings a check back to the crane.
- Carried the volume forward. H2 arrives in B with the row still in A. At 8,900 ms, compare [the detached drive](art/mounted-disk-detached.webp) with [the same drive mounted on H2](art/mounted-disk-attached.webp). Moving the spare to A restores 1/1. Removing the volume leaves a working writer that finds nothing.
- Checked both goals, direct taps, Undo and reload at 320, 390 and 1366 pixels wide. A second reviewer rechecked the detached lead and read stroke at 1×. Across 63 captures at DPR 1.25–3, no split art pixels or layer offsets appeared in motion, pause, reduced motion, rewind, resize or rotation. A second register workload checked overlapping writes, readback and remount. Renaming, reordering controls and changing the cost target preserved the work.
- Rechecked the first Tutorial into the second, then ran all 84 Campaign and 19 remaining Tutorial starters to a verdict on desktop and phone. Rechecked Fleet contract into Moonshot. At 37 s H64 now reports 79 replies in the same second as the fleet’s 4,903. The outage and boot indicators still change immediately.
- Next, follow an edit through an overloaded read path. Check whether the floor distinguishes a busy writer from an unreachable one when the crew gets the same timeout.

## 2026-12-17 · Who answers when a bank goes dark?

[Play the cut](http://localhost:5173/campaign?chapter=moonshot&goal=6) · [Watch the installation grow](recordings/moonshot.mp4) · [Measurements](scaling.md) · [Hardware review](art-service-review.md#the-launch-fleet)

- Carried two installations from Fleet contract through all six Moonshot goals with reloads. A single power supply served 29.93% within 100 ms. Four supplies alone reached 88.86%. With more copies starting early, eight reservations delivered 56,061 of 57,640 on time for 119.36 credits. With 32 reservations, 56,062 arrived on time for 120.32 credits. Renaming, moving and regrading the profile kept all frame values and traffic identical.
- Independent review caught two false roles. Follow a Launch control read from the crew to H1 or H2, then watch Assembly shift finish its carton on the worker. A controller can place a Pod without a payload. Checked the read at 2,264 ms and the local completion at 6,004 ms. Kept the blue service and green placement cables separate in Moonshot. Moved the phone controls above both and started the failure review at the first actual miss.
- The same check found two more false stops in the release and storage workshops. Replay of the starting configurations produced 2,512 transfers across 42 controller registrations, none with a controller endpoint. The shared registration test now rejects data trips through a dedicated controller. On the recovery board the holder stays online as a writer restarts. At 8,040 ms the replacement writer is on H2. The small host blade still needs inspection to read the stored value.
- Played the fifth goals of [Mission relay](scripts/mission-relay.md) and [Launch screenings](scripts/overnight-farm.md). More West readers moved work onto an already busy private link. A collector restart lost 200 log lines despite timely replies.
- Production runs finished all 84 Campaign starters and 19 fitted Tutorial starters on desktop and phone. Built the first Tutorial separately and continued to the second. Checked 58 views spanning 320–1440 CSS pixels, DPR 1.25–2.625, motion, reduced motion, pause, rewind, resize and rotation. No pixel drift in the exposed art. During motion, exclude the text overlay at both sample times as the width of its counter changes.
- Next, follow a hot drawing through a shared origin during scale-out. Test whether one missed crew can still be traced at full load. Moonshot currently sells one read-only version and samples cable traffic.

## 2026-12-17 · Should a fin leave the roof?

[Play Control room](http://localhost:5173/campaign?chapter=control-room&goal=1) · [Watch the worker move](recordings/fin-worker.mp4) · [Sprite review](art-service-review.md#moving-the-fin-worker) · [Try it](scripts/agent-platform.md)

The budget failure blamed fins but sent a reviewer to a different order. Now **See** opens Fin #12. Follow the mint tray, [drag the blue fixture](art/fin-move.webp) between Celery and Node.js, then **Watch** the same request. A second reviewer found that a simultaneous nozzle check could displace the selected cone after adding a worker. The replay now retains the check and its pickup or arrival across edits.

1. **Choose where to work.** The [queued fin](art/fin-press.webp) waits 1,004 ms and costs 600 tokens. [Two local batches](art/fin-local.webp) cost 200 together. This saves 2,400 tokens across the shift. Sharing context with Redis saves the remaining 1,800. One shared worker still leaves a capsule late under parallel checks. Two Main slots pass at 4,800 tokens and a 1,472 ms worst review.
2. **Make the ID usable.** That build issues an ID as late as 1,472 ms. First byte gives 36 missing-ID replies. Issuing on enqueue and polling every 250 ms meets the deadline with 117 GETs. Polling every 500 ms saves 18 reads but takes up to 432 ms to discover a result.
3. **Try one worker too many.** At 2× CPU with capsules on Fast, three Main workers plus one Fast incur 15 retries and 1,168 ms worst support time. Tap the press countdown until [all calls finish](art/fin-retry.webp). The capsule still waits 20 ms before trying again. Remove one Main worker. The same capsule gets service immediately on pickup, retries drop to zero and worst support falls to 418 ms.
4. **Interrupt the review.** Acknowledging on pickup loses two orders. The recovery grade now says “No recovery” when none resumed. Acknowledging after work and allowing three attempts restores both but repeats five checks. SQL checkpoints keep the completed checks and reduce the bill from 7,800 to 6,800. Rewind the crash to its 456 ms charge or the 56 ms queue arrival. The selected event wins timestamp ties.

Played Mission relay through all four shifts into Flight computer. In Tutorial 20 both a three-floor local build and two separate rendering slots met the preview deadline. The worker, queue, storage and provider rules are unchanged. Shared platform observations feed job histories, cargo, controls and the replay clock. Before and after, 33 installations on two seeds and four custom runs matched on grades, focus, mark identities and timings. Renaming, reordering and changing a grading threshold left the work unchanged.

Verified **Watch** on desktop and emulated phone. Capsule #3 paused in the registration queue, passed the idle tubes with 20 ms left and stopped at the completed GET at 1,358 ms. The save at 1,232 ms was earlier than the crew’s reply. Both shared suites passed. The production smoke check opened and measured 76 Campaign starters and 19 fitted Tutorial boards at both widths, then played the guided first lesson into the second. Only the focused routes above were played through to wins.

## 2026-12-17 · Where did the 200 ms go?

[Play The last revision](http://localhost:5173/campaign?chapter=mission-relay&goal=4) · [Watch both repairs in 31 seconds](recordings/relay-press.mp4) · [Inspect the press and rack](art-service-review.md#the-shared-stamp-press) · [Try the same two reads](scripts/mission-relay.md#two-refusals-at-one-press)

East had four identical blue slots and a control marked “Pods 2”. Even tapping a stamp Pod opened the public entrance. Now the plum dies on East match the Editions press across the cable. Tap a blade to open its owner or [drag to preview the count](art/relay-replicas.webp). Fiber still connects the host.

1. **Follow group 51.** Two Pods at each service passed the third shift at 97.68%. At 200 reads/s that build manages 26.59%. Another die fixes this group’s refusal, bringing the copy back in 136.18 ms. The shift still misses its target at 43.41%.
2. **Follow group 5.** The [same press refuses another stamp](art/relay-queue.webp). Tap the 166 ms wait on East. The queue ate most of the 200 ms allowance before the stamp request arrived. Add a blue Pod there and watch the same [stamp](art/relay-seal.webp) and [copy](art/relay-sky.webp) come back in 38.73 ms. Undo restores the refusal. The repair reaches 97.70% for 10.99 credits.
3. **Check the machinery.** A reviewer caught the head joining another Pod mid-stroke. A second caught the deck shifting during a tap. Whole turns and a stable receipt fixed both. Five screen sizes held the grid through replay and resize. The two browser journeys continued from Launch screenings through all four promises into Control room. Earlier in the pass, desktop and phone each ran 76 Campaign starters, 19 fitted Tutorial examples and the construction lesson into Queues and capacity.

## 2026-12-17 · Did the read get through the door?

[Play Mission relay](http://localhost:5173/campaign?chapter=mission-relay&goal=1) · [Watch both repairs in 32 seconds](recordings/mission-entrances.mp4) · [Inspect the signals and lift](art-service-review.md#the-crew-address-clock) · [Try the four workloads](scripts/mission-relay.md#follow-a-cached-address)

- **Follow group 32.** At 5,014.29 ms the [West barrier is down](art/relay-shut.webp). The blue Pod is running. This group has 3.43 s of West left on its clock. Four separate reads fail before the dish moves again. The focused replay now isolates the real cable crossings, damage and receiver for this group. Capacity and outages remain shared. A read that never left the customer produces no traveling bolt.
- **Change one thing.** Drop the TTL to zero, finish and tap the crew dock. That very same read gets a fresh address and a copy from East in 19.36 ms. Carry the build forward. Now group 10 [reaches East](art/relay-refusal.webp) but the Pod refuses it. Of 821 refusals only 15 were visible in the sampled journal. Capturing each admission in the shared infrastructure observer lets every group explain the refusal. A second East Pod gets that same group a copy and raises timely reads from 67.61% to 95.53%.
- **Keep following the pressure.** Four browser journeys carried the installation from Launch screenings through all four promises to Control room. Adding the stamps put traffic on the private circuit. The balanced two-Pod installation at each of West, East and Editions fell from 97.68% to 26.59% as demand rose. Adding a Pod at East and Editions restored 97.70% for 10.99 credits. Buying a third West Pod as well cost 11.79 with the same deliveries.
- **Review in motion.** The sprite reviewer caught a floating mast, a dim pulse and a copy that popped into place. The semaphore now attaches to the chassis, the tracked pulse fills its jacket and [the lift rises](art/relay-lift.webp) through the next five idle milliseconds. A second reviewer caught the steps scrolling out of view in [short landscape](art/relay-landscape.webp). In 52 final captures, including 20 moving frames, 15,805,818 sampled art cells held the grid through pause, resume, rewind and resize.
- **Keep measurement independent.** All 68 comparisons across two seeds agreed with the earlier service, cost and timing results. Renaming and reordering the content or changing the target left the work alone. Six synthetic book and stock runs covered both entrances down and unfinished reads at closing. Replaying 31,200 visits across ten installations found no lost timestamps, fabricated sends or broken time conversions. Both screen sizes finished 76 Campaign starters and 19 fitted Tutorial examples. The construction lesson continued to Queues and capacity.

## 2026-12-17 · Which cone got the cross?

[Play Two parts must fit](http://localhost:5173/campaign?chapter=blueprint-depot&goal=4) · [Watch the 36-second replay](recordings/depot-verdict.mp4) · [Inspect the pistons and cargo](art-module-review.md#the-depot-reader) · [Compare five builds](campaign-playtest-report.md#the-blueprint-depot)

- **Keep the evidence on the lift.** At 140.25 ms, tapping #12 used to leave only correct gold-banded cones beside a red light. The press now seats the unbanded cone for its own verdict. Both pistons retract with the lift. The bend toward socket 6 keeps them visible. Compare [the cross](art/depot-press-red.webp) with [the check](art/depot-press-green.webp) when Sol changes her ticket.
- **Ride the train.** Tap the pilot to replay a whole return, an arriving car to follow it to inspection or a stamped car to freeze there. Cards stay in wire order. The tray follows the train while the dial follows the reader. At 70 ms in Search rush with Tank and its index, Sol has a delivery, Rae has rows on the conveyor and Tao owns the disk.
- **Try both placements.** Pick up [Nozzle from the rejection](art/depot-field.webp). Starting with Tank, the Tank index and a limit of five, two skips occupy 7 ms of cable time. Move the index to Nozzle alone and Sol waits 43.75 ms past her deadline. Keep the Tank index and add Nozzle to SQL. Now #52 and #46 ride in place of #12 and #55. Both fit, but the [page is full](art/depot-full.webp). Lowering the limit to three cuts the original 53.75 ms to 45.75 ms. Carry that limit forward and the next list is too short.
- **Check the handoffs.** Five browser journeys ran from Rae’s kit service through every depot promise into Six launch crews, including touch, keyboard, Undo and reload. The query tray now sits above the controls in portrait and beside the press in [short landscape](art/depot-landscape.webp). A 40 px pause jump and a fractional scroll into transparent canvas padding both surfaced during review. After correction, 67 captures across seven configurations included 28 in motion. All 16,384,846 sampled art pixels held their grid, including 854,651 around Reply. Paused and rewound frames agreed at DPR 1.25, 1.5, 2, 2.625 and 2.75.
- **Check the shared rules.** The simulation records the mismatching field and each row’s cable reservation. The roof uses those events and the shared playhead. No changes to service times, deadlines or scoring. Reordering, relabeling and changing the pass threshold preserved work. An independent book search found a local acceptance coincident with a sibling failure. The press now shows that decision even though no list reaches the reader.

The production smoke pass checked the visible verdict for all 76 Campaign starters at 1366×768, 390×844 and 568×320. On desktop and portrait phone it also checked 19 fitted Tutorial positions and played the first lesson into the second. Only the depot and its neighboring transitions received the full playthrough above.

## 2026-12-17 · Did the film survive the outage?

[Play Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=1) · [Watch all four shifts](recordings/launch-screenings.mp4) · [Review the hardware](art-service-review.md#the-interrupted-worker) · [Compare builds](scripts/overnight-farm.md#pod-deck-playtest)

- **Follow one order.** The old deck made a finished batch look like an empty rack. Tap a reel on RabbitMQ or its [green printer](art/screening-printers.webp). The same delivery stays selected across the power cut and replacement Pod. A correct film reply lights a small launch screen. Tap it to replay the delivery. Export cartons share the queue and leave the screen alone.
- **Separate the waits.** Film #1 loses power with 504 ms left. Host boot begins at 8 s, Pod startup at 11 s and handoff at 12 s. The replacement starts a full 4,500 ms at 12,004 ms. Three Spot workers deliver 3/6. Two owned workers can deliver all six. A second synthetic outage at 14 s exposed a rewind to the wrong attempt. The review now keeps the second cut selected at 13,999 ms.
- **Carry the decision.** The [five-slot sidecar build](art/screening-readers.webp) logs all 3,024 replies but refuses 376 reads. The [last export](art/screening-export.webp) later misses closing by 4 ms. With a resident exporter, one logger per host and three render Pods, moving the cut to 6 s makes Spot viable at 6.56 credits. Two render Pods cost the same and ship only 8/10.
- **Look closely.** Independent reviews caught a waiting export jumping to the first film, overlapping controls on a phone and a stamp tap also toggling the key. Rechecked from Launch archive through Mission relay on keyboard, touch, drag, rotation and reload. The booth and both rack views share the same sprites across devices. Sixteen captures of work, projection, resizing and sidecar load at DPR 1.25, 2 and 2.625 yielded 1,195,753 uniform art cells outside the controls. Pausing and rewinding restored the same frame.
- **Check shared rules.** Every broker batch uses the same admission, assignment, retry and settlement records. Both hybrid workshops replay eight packages without a film screen. The 648 settings across four shifts kept their verdicts. Renaming, reordering and regrading preserved the measured work. Both desktop and phone reached verdicts on all 76 Campaign starters and 19 fitted Tutorial starters. Built the first Tutorial separately and carried on to the second.

## 2026-12-17 · What does the crew actually have?

[Play Launch archive](http://localhost:5173/campaign?chapter=launch-archive&goal=1) · [Watch all six shifts](recordings/launch-archive.mp4) · [Inspect the mechanisms](art-service-review.md#launch-archive)

- **Follow the delay.** The mission picked Model 67 while the old diagram showed a different successful read. Watch now follows the 217 ms wait to the exact build occupying A. Drag Build to the vacant middle pad. Reads recover, but all eight orders wait until someone takes them off RabbitMQ.
- **Compare the two clocks.** [Model 265’s ticket](art/archive-claim.webp) prints in 24 ms. Its [master](art/archive-master.webp) reaches S3 in 314 ms. With the next workload, two and four slots both give 51 ms p95 receipts. Ten unfinished packages fall to two. Retesting follows Model 532 in both runs. At final close, four slots leave nine orders unfinished. Six clear them, including [the same Model 982](art/archive-close.webp).
- **Check the evidence.** Carried the installation from Junior Launch control into Senior Launch archive and through to Launch screenings, including reload, Undo, a CPU-first alternative and a stronger replica. The shared statistics now include all 5,382 successful final-shift downloads. Package p99 is 227 ms. The rolling window gave 239 ms. No verdict changed in 57 sampled runs. Seeded repeats, renamed and reordered content, stricter goals and a separate single-key workload verified the measurement boundary.
- **Review and follow-up.** The independent art review caught a triangle left over after rewinding the paper feed and a previous master on a pending order. Verified both fixes. On short phones the clock buttons now bring the crane back into view. The two FFmpeg slot lamps can still merge at minimum zoom. Next, take the winning archive into Launch screenings and check whether players can tell a blocked Pod from a full worker by watching the reel and the input lift.
- Ran all 76 Campaign starters and the 19 fitted Tutorial starters on desktop and phone. Built the first Tutorial separately, delivered 3/3 and continued to the second lesson. Checked exact replay, reduced motion, rotation and native pixel blocks at 1.25×, 2× and 2.625× display density. Across 30 screenshots, 95,700 sampled cells aligned with the sky grid. All 22,330 two-by-two blocks had uniform pixels. All 34 shared tests passed.

## 2026-12-17 · Which Pod got the read?

[Play Launch control](http://localhost:5173/campaign?chapter=launch-control&goal=1) · [Watch the six shifts](recordings/launch-control.mp4) · [Inspect each mechanism](art-service-review.md#launch-control)

- The warm hosts handled 1,460 reads each. The old journal showed H1 every time it sampled. The journal now includes each answering Pod and the deck can follow any dispatch. Read 40 was refused at 2,264 ms. With two Pods the same request returned in 19.36 ms. The replay now shows 40 routed and one miss at refusal, then 42 routed at the repaired delivery.
- The physical switches, power plug and draggable rental timer let players test placement, scaling and boot time independently. Keep **First miss** on passing runs. A 4–16 s lease saves 1.28 credits but strands a read on H2 and another on the wire.
- Carried Assembly shift through all six goals to Launch archive. Pack and Spread both won the host outage. Replayed a separate library workload and the mixed reader and worker floor. Renaming, reordering and changing only the grading targets preserved the measured work.
- Independent review caught the hidden impeller, stale totals and a label over the second reader in landscape. Checked motion, pause, reverse, resize and touch at 1.25×, 2× and 2.625× display density. Hover now lights native rails. The sky accounts for scroll rounding. Short phones still need a swipe for the full lease strip.
- On the production build, finished all 76 Campaign starters and the 19 fitted Tutorial starters on desktop and phone. Built the first Tutorial separately, delivered 3/3 and continued to the second lesson. All 34 shared tests passed. Both bakes reproduced the shipped art. Across 50 screenshots the sampled rack had zero split pixels in 201,500 checked art cells.

## 2026-12-17 · Who is waiting for a worker?

[Play Ten launches](http://localhost:5173/campaign?chapter=assembly-shift&goal=2) · [Watch the four goals](recordings/assembly-shift.mp4) · [Carton](art/assembly-queue.webp) · [Press](art/assembly-press.webp) · [Component review](art-service-review.md#assembly-shift)

- Request ten Pods with four slots each. Only two fit. Eight Pod stamps wait for space and eight kits wait on RabbitMQ. Tap Kai's carton. At 6,500 ms Kai has waited 5,004 ms, crossed the cable in 4 ms and received 492 ms of work. Change the size to one slot and all ten crews ship by 11,004 ms.
- The same installation misses Rae's next deadline by 4,904 ms. The earlier receipt called that on time. **Watch Rae** now pauses at the personal deadline with the kit still on the press. The name plays through delivery. Kept the [four workloads and deadlines](scripts/assembly-shift.md#why-keep-these-four-goals). The shared application follows actual broker and worker events.
- Independent review caught a carton visible on both ends of the cable and an empty press that gave no proof of shipment. The rollers clear before pickup and a confirmed shipment leaves a printed slip. At 16.5 seconds in the recording, two receipts stay in their beds as the next kits leave the sorter. Kai's collars wait for the new carton.
- Tested full carries from The fifth disk into Launch control. The production pass covered all 76 Campaign starters and the 19 fitted Tutorial starters on desktop and phone. Built the first Tutorial on both and advanced to Queues and capacity. Drag, Undo and reload worked. Motion, pause, reduced motion, rewind, rotation and resize kept 1,036,592 sampled blocks on the sky grid. Short phones can need a scroll for the lower controls.

## 2026-12-17 · Can a fast read still be wrong?

[Play Moving day](http://localhost:5173/campaign?chapter=fifth-disk&goal=3) · [Watch The fifth disk](recordings/fifth-disk.mp4) · [Map at 8,030 ms](art/stale-blueprint.webp) · [Same instant on the floor](art/blueprint-shelves.webp) · [Mechanisms and poses](art-service-review.md#the-fifth-disk)

- A pilot complained about v2 while the shelf already showed v31. **Watch Rae** now rewinds the actual request. D5 answered in 30 ms. D4 had the required v9. Customers explains the missed visit. The verified route delivered v9 in exactly the same time.
- Drag a lever and watch the five counts change. Release to measure. Independent review caught a cap that snapped short, a pallet leaving from the hash address and an amber dial with a green shelf. The handle now follows the grip. The [copy](art/moving-blueprint.webp) leaves D4 and lands on D5. Tap a time for the actual command result. A switch at 11 s can be verified and still miss the 9 s rush.
- The shared migration resource schedules consecutive cable hops, reserves destination service when a row arrives and applies edits at disk completion. The read freezes at lookup. A receipt earns credit on delivery. [Results](scripts/fifth-disk.md#playtest-evidence) include 256 maps, 1,200 pilot visits, both recovery paths, renamed and regraded runs and an unrelated book catalog. Kept the deadlines.
- Six carry runs from Two launch sites through Assembly shift included Undo, reload, touch, mouse and rotation. Motion, pause, reduced motion, rewind and resize kept 540,960 sampled map pixels on the sky grid. All 76 Campaign and 19 fitted Tutorial starters reached a verdict on desktop and phone. Built the first Tutorial from scratch on both and continued into Queues and capacity. A short phone can need a scroll to the last controls.

## 2026-12-17 · What did Kai’s receipt guarantee?

[Play Two launch sites](http://localhost:5173/campaign?chapter=two-launch-sites&goal=1) · [Watch all four goals](recordings/two-launch-sites.mp4) · [Phone at 90 ms](art/two-launch-sites.webp) · [Call lamps](art-module-review.md#the-commit-lamps) · [Vaults](art-service-review.md#the-two-vaults)

- The Call now carries one or two glass lamps. The selected kit stays visible on both shelves when another pilot arrives. Tap Writer, Copy and Receipt to compare the same edit. At 66.5 ms a local receipt satisfied Kai’s draft. The same receipt failed flight approval because the copy arrived at 139.5 ms. The second lamp lit only when confirmation returned at 143.5 ms.
- An independent art review caught bright idle glass and a shelf label that switched kits. Dimmed unused lamps, mounted two registers on each building and moved cut and takeover policies onto the equipment. The outbound lift now completes its stroke even if no answer returns. Paz’s lost reply and a delivered refusal lead to different visits.
- Played from The review room into The fifth disk, including mirrored Filter routes, reload and Undo. The shared grader now checks who actually got the refusal. In [576 sampled builds](campaign-playtest-report.md#two-launch-sites), changing the labels, goal order and thresholds left machine behavior intact. The unsafe takeover delivered every reply while exposing two red keys for 55 ms. Kept the existing deadlines.
- Compared motion, pause, reversal, reduced motion and resizing at DPR 1.25, 2 and 2.625. All 1,210,380 sampled art pixels around the two roof vaults and 55,200 around the service writer were aligned with the sky and had uniform display blocks. Portrait playback kept the same deck origin from intake through the copy. Short landscape can still need a pan on the service floor. Replay shortcuts bring the relevant switches into view.
- All 76 Campaign starters and 19 fitted Tutorial starters reached a verdict on desktop and phone. Built the first Tutorial from its bare deck on both. Store delivered 1/3, Store and Clone delivered 3/3.

## 2026-12-17 · Why is Mina still waiting?

[Play The review room](http://localhost:5173/campaign?chapter=review-room&goal=1) · [Watch four goals](recordings/review-room.mp4) · [Phone at 3,520 ms](art/review-room.webp) · [Chambers](art-service-review.md#the-model-chambers) · [Roof](art-module-review.md#the-model-ticket)

- Preview 5 used to turn into a carton in RabbitMQ and disappear behind another job in Blender. The wire model now reaches its own scanning bed. Mina receives a ticket in 25.25 ms, waits 4,019.75 ms at the broker and sees a finished print after 4,538 ms total. Removing Reply leaves a real print and a disappointed customer. Her selected visit survives later orders.
- Priority alone moved timely previews from 19/24 to 20/24. Splitting the queue reached 24/24. The late rush rewarded helping an overloaded neighbour, the early rush needed a rental, and the smaller lease rewarded using an idle slot before the rush. With help in both directions B spent 44.25–6,044.25 ms on a final. Another player reserved two slots for finals and cleared the same four promises. Kept the prices and deadlines.
- A second reviewer checked each platen, dial, scanner, shutter and moving hood. The hood now accepts taps on the top storey. The selected pallet keeps its brass tag at the stop. Availability and acknowledgement also worked on two simultaneous film requests and a mapping job whose output preceded its receipt. Across 2,592 sampled installations on two boards, renaming, reversing and regrading preserved measured work.
- Carried the last uplink build through all four goals, Undo, reload and entry into Two launch sites. Verified playback, pause, rewind, reduced motion, resizing and rotation at DPR 1.25, 2 and 2.625. All 920,420 sampled art pixels around RabbitMQ and Blender A had uniform display blocks aligned to the sky. At 690×360 both workers now fit above the conveyor. At 844×390 a short pan reveals the upper drive caps or lower service controls.
- All 76 Campaign starters and 19 fitted Tutorial starters reached a verdict on desktop and phone. Built the remaining tutorial from the bare deck on both. Store alone returned 1/3. Adding Clone returned 3/3.

## 2026-12-17 · Did the save leave the dock?

[Play The launch uplink](http://localhost:5173/campaign?chapter=launch-uplink&goal=1) · [Watch one build across four goals](recordings/uplink-crews.mp4) · [Crew 2 on a phone](art/uplink-crews.webp) · [Dock](art-service-review.md#the-launch-reader) · [Roof](art-module-review.md#the-shared-exit)

- The first missed save at 36 ms highlighted Crew 1’s successful Call. Crew 4 now has its own ticket even though it never reached Node.js. An independent art review caught rejected cases falling onto the live wire. The reader, striped catch and gold clip now show sending, rejection and selection independently.
- Pairing the controls on each building lets the player change one limit at a time. A faster adapter trades four dock losses for three at Intake. In the burst, eight places prevent all dock losses but Crew 8 waits 84 ms. In the final wave the same two Calls give 11 timely deliveries with one Reply and 12 with two. A stale pickup links to the earlier refused save.
- Measured 24,624 requests across 2,592 sampled designs. Repeating, renaming, reversing goal order and changing targets preserved work. Six fractional deadline ties now agree with exact arithmetic. A separate sensor stream kept the same reservations when its cutoff moved from 95 to 94 ms. Separating its exits restored the sixth delivery.
- Carried the last film build into Junior, cleared all four goals, reloaded and entered The review room. Checked pause, rewind, rotation, reduced motion and resizing at DPR 1.25, 2 and 2.625. All 1,353,320 sampled blocks on the visible dock and PostgreSQL surfaces had uniform pixels and shared the sky’s grid. Rotating to 690×360 used to hide the entire sender. Both buildings and the ticket rows now fit together. Short screens still scroll between the goal and the floor. At 320×568 a swipe reveals the CPU controls.
- All 76 Campaign starters reached a verdict at 1366×768 and 390×844. The phone tutorial still needed Store and Clone after Echo delivered 0/3. The next lesson moved from 3/12 to 12/12 with a second disk lane. The first disk stroke still took 32 ms.

## 2026-12-17 · Who is holding Preview #2?

[Play the rehearsal](http://localhost:5173/campaign?chapter=launch-replays&goal=1) · [Watch the two repairs](recordings/launch-film.mp4) · [Phone at 2,200 ms](art/launch-film.webp) · [Roof](art-module-review.md#the-film-ticket) · [Workers](art-service-review.md#the-film-chamber)

- Carried the museum win through four Launch replays goals, a reload and the Junior handoff. The original first miss highlighted HD #4’s successful receipt. **Watch queue** now follows Preview #2 behind HD #1. Sorting the jobs moves its receipt from 53.5 to 65.75 ms and its finish from 6,031.75 to 2,027.75 ms. That slower receipt buys the crew four seconds.
- A second player followed the turquoise reel into the inspector and found a nose cone. The three sockets now show the original, the actual confirmation and the output. With Reply removed, all eight films still finish. None gets a receipt. With one private cable missing, **Watch upload** ends on a mint master still sitting at its encoder.
- The shared replay links the producer, broker, slot and archive by the submitted request. Renaming the jobs initially changed a label on the payload. Moving the name onto the replay restored identical processing records. Checked 2,592 builds across both film and model workloads, 474 repeat, rename, reorder and target comparisons, and an independent map renderer including a late final hop.
- Ran all 76 Campaign starters at 1366×768 and 390×844. Checked play, pause, rewind, reduced motion, rotation and resize at DPR 1.25, 2 and 2.625. All 738,680 sampled blocks inside the visible broker and encoder were uniform. The 390 px portrait dial now fits beside B. A 320×640 phone and short landscape still need scrolling or panning. The report can grow at the finish.

## 2026-12-17 · How did Bo get fins from an empty shelf?

[Try the replacement](http://localhost:5173/campaign?chapter=museum-tickets&goal=2) · [Watch both races](recordings/museum-cache.mp4) · [Bo’s ticket on a phone](art/museum-ticket.webp) · [Roof](art-module-review.md#the-museum-ticket) · [Cache and dock](art-service-review.md#the-two-pocket-cache)

- Carried the last Six launch crews win into the museum and played all five goals. On the second direct starter switch Keep to Purge. The cache answers Bo at 206.25 ms, the nozzle commits at 212, the purge finishes at 217 and the fins reach him at 218.25. Replaying the failure used to light Rae’s successful Reply. **Trace Bo** now follows the real overlap. Routing the loaded save around the cache beats the scan and changes 4/5 to 5/5.
- Watch the full shelf at 12–18 seconds in the recording. One hit changes the next eviction under LRU. A gold tab moves while both parts stay put. The arm clears one pocket before filing the tank. Correct copies can still cost too much. An independent reviewer could see the fourth read leave a coral mark beside Sol’s check. With Bo last, the same policy loses the nozzle. Both winning tours spend three reads.
- Replayed five layouts × eight policy combinations × five goals. All 1,080 customer attempts retained their original timings, contents and grades. Reordering and renaming preserved the runs. A stricter target changed only the verdict. Unrelated book lookups exercised the same expiry and replacement rules. The 200 runs covered 1,086 cache contacts, 406 completed origin reads and 10,210 forward and reverse observations. The separate pace review checked 504 workloads and 2,346 occupied returns.
- Completed all 76 Campaign starters in the production build at desktop and touch sizes. Checked moving, paused, reduced-motion and resized frames at DPR 1.25, 2 and 2.625. All 708,697 sampled pixel blocks inside the two machines’ visible regions were uniform. The viewport edge can crop the far casing. The compact roof held still through play, pause and the change from Bo to Rae on a 390 px phone. The final report can still expand.

## 2026-12-17 · Where did the nozzle go?

[Play the recall](http://localhost:5173/campaign?chapter=launch-crews&goal=2) · [Watch the two layouts](recordings/crew-records.mp4) · [Pack](art-module-review.md#the-assembly-press) · [Postgres and the crane](art-service-review.md#the-recall-counter)

The recording starts with Turn. At 9.7 s the replay switches to ¼× for the recall. Compare the original write with the new save at 20.4 s. At 26 s watch the press file the plan before the nozzle arrives. The entire recording uses the playable platform.

- Carried the last Depot win into Six launch crews and played through all six goals. One shared nozzle made Postgres rewrite nine records. Dispatch waited 91.25 ms against a 40 ms promise. Storing its key cut the save to 35.25 ms. Now each pickup brings two rows to Pack. The last rocket takes 227.75 of 240 ms. The next change to both tank and nozzle rewards sharing the engine instead.
- The first plan used to disappear. A reviewer could see a nozzle become a rocket with nothing else present. A blue sheet now waits under the next load. Each closure makes one assembly. An independent replay caught the count flashing back to Call between cars. It stays with the filed sheets. The dock raises the finished item and the inspector retains the parts and revisions.
- Replayed the 32 storage choices on each workload plus the six starting positions. Renaming and reordering preserved the runs. A 1 ms deadline changed only the verdicts. An unrelated atlas with a map and a revised legend reproduced the extra read, the smaller write and a stale prepared copy. See the [measured comparisons](campaign-playtest-report.md#six-launch-crews).
- Checked the controls through all six goals at eight viewport sizes. The compact tray keeps the selected crew in view. At 320×640, Controls ↓ brings the lower switches into reach. The outer deck can still require panning. Verified play, pause, reverse seek, rotation and reduced motion. A fractional edge on the rotating moon behind Postgres broke the shared grid at DPR 2.625. Rounding its paint box and clipping to the original diameter removed all 389 split blocks across 283,195 samples.

## 2026-12-17 · Why did three cones take so long?

[Try A dozen cones](http://localhost:5173/campaign?chapter=blueprint-depot&goal=1) · [Watch the depot at 1×](recordings/depot-reader.mp4) · [PostgreSQL](art-service-review.md#the-depot-return-belt) · [SQL and Reply](art-module-review.md#the-depot-reader)

- Sol got the right three plans 25.25 ms late. All twelve rode the cable. A limit alone sent three and only one fit. Matching Tank before taking three gave her the right list in the same 53.75 ms. The drum still read twelve in both runs.
- Reviewed the PostgreSQL reader, intake and discharge separately. A second reviewer spotted waiting tickets hiding outbound cones. New forks hold them above the rollers. The fiber and both lifts carry the returning row’s color. The upper gold band identifies nozzle fit.
- The tray had buried the keepers behind six later arrivals. Kept plans now stay visible. Tap a skipped plan to rewind to Reply’s decision. After the third order the tray explains Bo’s two late receipts. Tap Sol above the crane to review the later successful list.
- Replayed all [five orders](campaign-playtest-report.md#the-blueprint-depot), including an incomplete route and alternative wins. The 53.5-second recording shows the first four on the live platform before the last camera adjustment. Compare [#12 rejected](art/depot-reinforced.webp) and [#12 kept](art/depot-standard.webp) at the same instant. The camera now leaves room for the dock control under the results. On short phones use **Node.js roof** to reframe and scroll for the remaining sockets or tools.
- All 76 starting installations reached a verdict on desktop and phone. Across 50 samples of the reader in motion, at rest and after resize, 725,111 visible art pixels outside the controls stayed aligned. The [shared reader](../../app/src/lib/pallet/works/table-reader.ts) also replayed a book catalog with an empty result, two editions, an edit, a later lookup and a malformed request.

## 2026-12-17 · Which host has the nozzle?

[Build the first server](http://localhost:5173/tutorial?lesson=kits/first-server/1) · [Watch the handoff](recordings/kit-inserts.mp4) · [Compare A](art/kit-file-A.webp) and [B](art/kit-file-B.webp) at 123 ms

- Can the crew pick up a copy at a different counter? The anonymous cartons used to hide a stale read. The visible insert now follows the actual row. The stamp stays on the ticket. A local SQLite file occupies a one-tile shelf on its own roof.
- Echo instead of Store left the old fins in place. Two fast copies of those fins scored zero. Store and Clone delivered the check at 53 ms and nozzles at 128 and 193 ms. In [The second host](http://localhost:5173/campaign?chapter=kit-service&goal=2), A had a nozzle and B still had fins. Both had to reach the same saved revision. Sharing PostgreSQL gave Rae her copy in 57.25 ms.
- An independent review caught the check vanishing when the player fixed the route. The lift now uses the gap to the next delivery. In the twenty-request burst, one pool connection served 12/22 in time, bypass served 20/22, and four or ten served 22/22. Keep both wins.
- Replayed the last Tutorial into Campaign, all four kit goals and the four display profiles in the [building review](art-service-review.md#the-open-kit-carrier). The short landscape editor opens on the working roof. Use **↑ Goal** to see the brief. All 76 Campaign starters reached a verdict on desktop and phone. The 58.1-second recording uses the real platforms at 30 fps.

## 2026-12-17 · Six hours for a host, one more for a Pod

[Play Fleet contract](http://localhost:5173/campaign?chapter=fleet-contract&goal=1) · [Watch the rush and the outage](recordings/fleet-peak.mp4) · [Hour 7](art/fleet-starting.webp) · [Phone](art/fleet-rapid.webp)

- Would you rent earlier or keep paying for idle hosts? The old dock still showed the first 9/16 shortage after service reached 16/16. The plan could show Expected while the receipt described Rapid. One forecast and one hourly close now drive the machines, order, inspection and plan.
- Try **Watch peak**. On day 91 the seven amber rental contacts turn green at hour 7. The press still has 14 Pods starting. The crews get their first full order at hour 8. Pause at hour 2, keep four hosts warm, add twelve for the peak and compare four hours of lead time with six. Undo recovers the same hour and its 9/16 order.
- Two reviewers caught hidden printer controls, an unreachable forecast tab and a particularly good puzzle in Rapid. At hour 7, four Pods are waiting for space while ten are starting. Both counts now fit below the press. Select **Outage** by a purchase to watch a rental restore service while the broken contact stays red.
- Carried all four goals through First unfinished goal into Rae’s kit service and reloaded on desktop and touch. [Balance and engine checks](campaign-playtest-report.md#fleet-contract) · [Art coverage](art-service-review.md#the-pod-press-and-the-host-banks). Very short screens still scroll. The contacts count pooled capacity. An individual Pod has no persistent host identity in this model.

The production sweep reached a verdict on all 76 Campaign starters at 1366×768 and 390×844. Scenarios → Tutorial opened The new nozzle on the phone. The integrated recording runs 34.7 seconds at 30 fps. The detailed replay showed all twelve press poses in forty consecutive frames and held a single pose when paused.

## 2026-12-17 · The first word

[Play Flight computer](http://localhost:5173/campaign?chapter=flight-computer&goal=1) · [Watch the first two shifts](recordings/flight-stream.mp4) · [Inspect the machines](art-service-review.md#the-teleprinter) · [Compare builds](campaign-playtest-report.md#control-room-and-flight-computer)

Chat 8 wants a cone. Report 5 has the only GPU slot. On the starter, Finish → See → Queue identifies the job in the way. The GPU button shows 1,955 ms of waiting. At First, put a second slot on A. The crew gets its first word in 741 ms, down from 2,103. Queueing fell to 498 ms even though the faster decoder took longer to get started. Undo returns to the original word.

- The shared inference model measures tokens as they arrive. The numbered teleprinter, socket flags, cable pulses and magnifier follow one reservation. Switching between two simultaneous chats changes the paper from 1/24 to 16/24 at the same instant.
- In the outage, report 9 reached [16/180 at close](art/stream-cutoff.webp). One more slot [finishes it](art/stream-last.webp) but chat still misses. The split queues pass. The rehearsal cuts the budget. In the countdown a cable lets B borrow idle slots on GPU A.
- An independent reviewer found the journal displaying another crew’s tanks and the queue taking its own closing verdict as a new job. Rechecked selection and rewind. Three waiting cartons stay three through close. Replayed all four goals into Fleet contract and reloaded on desktop and phone. All 76 Campaign starters reached a verdict on both. Very short screens still scroll.

## 2026-12-17 · Whose ticket is that?

[Play Control room](http://localhost:5173/campaign?chapter=control-room&goal=4) · [Watch the platform](recordings/job-tracking.mp4) · [Follow a review](scripts/agent-platform.md#follow-a-review) · [Art and motion evidence](art-service-review.md#one-review-at-the-desk)

A green check was still on the crane when the tank check crashed. It belonged to job 5. The crew waiting for review 1 had heard “running” at 464 ms. The worker failed at 656 and the crew learned at 738. Track the numbered ticket and use Next GET to see the delay. At 656, change confirmation, attempts and checkpoint storage without moving the cursor. Two pins on the worker disappear on a crash. Two pins on the database survive it.

- Replayed all four goals and carried the build into Flight computer. At the provider limit a fourth slot held up support for 1,168 ms. The jump now opens on the first refusal at 130 ms. A three-slot build served support in 418 ms.
- Independent reviewers found a phantom carton on a missed read, a loss burst on the surviving worker and two simultaneous repeats described as one. Rechecked the empty shelf, nickel press, striped stop and both retries on the live floor. Keeping work in SQL saved five repeats across two crashes. All 76 Campaign goals returned a verdict on both desktop and phone in the production build.
- The next question for this desk is how easily a player can follow a different crew in a dense burst. Shared machinery still shows one representative stroke when several requests coincide. On short phones the lower buildings require scrolling.

## 2026-12-17 · Why keep trying West?

[Play Mission relay](http://localhost:5173/campaign?chapter=mission-relay&goal=1) · [21-second replay](recordings/mission-address.mp4) · [Step through group 32](scripts/mission-relay.md#follow-a-cached-address) · [Building review](art-service-review.md#the-crew-address-clock)

The old floor sent cached reads through DNS. The new dish moves on fresh queries. A shutter and clock at the dock show which entrance one group remembers. At 5,000 ms the West cable breaks. At 5,014.29 ms group 32 tries its saved address. Four reads fail before the next lookup returns East. A separate stop shows the copy arriving 19.36 ms later. The independent review caught the expired shutter still reporting a blocked address, a clipped group number and East’s refusal count sitting over West. Rechecked all three corrections.

The shared cache now treats a read scheduled at expiry as due for refresh even when adding the lifetime rounds one floating-point step higher. The six-second starter delivered 874/1,050 on time, up from 859 immediately before the fix. Zero TTL delivered 1,049. On both screens we carried two East Pods and a single West Pod into the edition check. We kept all three cables for the final shift and reached Staff. [Compare the two passing builds](campaign-playtest-report.md#launch-archive-and-mission-relay).

All 76 Campaign starters reached a verdict on each screen. Reversing the four goals, changing their names and demanding 100% left the event logs and measured outcomes intact at seeds 17 and 7143. Only the verdict changed on a previously passing build.

## 2026-12-17 · What came back to Rae?

[Play The new nozzle](http://localhost:5173/tutorial?lesson=kits/first-server/1) · [Watch the repair](recordings/nozzle-receipt.mp4) · [Phone at 1×](art/nozzle-receipt.webp) · [Dock and parts](art-service-review.md#the-dock-receipt) · [Into Campaign](campaign-playtest-report.md#from-the-tutorial-to-the-night-shift)

An independent review found an empty lift above the save slip and a whole carton tumbling out of an empty reply. Now the rollers feed a punched check up through the dock when the receipt arrives. Echo brings back two empty sockets with raised red stops. Fit Clone on the right and the same requests bring back the cone and nozzle twice. The number of correct replies rises from 1/3 to 3/3.

Pause at 80 ms. Inspecting the outbound ticket now follows that call to its own stop. On Night shift the starter loses it at Reply at 84.5 ms. The previous save clears when the read leaves, and nothing rises for an upstream failure. The replay pairs dispatch and stop by request identity, including repeated reads of the same kit. Checked 331 dispatches across the 96 Tutorial and Campaign starters and separate same-key retries.

In [Two owners](http://localhost:5173/tutorial?lesson=kits/sharding/1), the save at 114.5 ms succeeded but took 82.5 ms against 72 ms. The red lamp was easy to miss under the paper. A [red clock](art/late-save.webp) now rises beside the check for a late receipt. Bo gets both signals in Blueprint Depot when save #12 arrives 6.5 ms late.

The reviewer also caught guidance over the phone tools. Resume now fits on the button in landscape. Pausing leaves the deck in place. Across 30 captures around the crane, all 11,102 sampled art pixels per capture held their grid through motion, pause, resize and rotation. A backward seek reproduced the same canvas on four layouts. All 76 Campaign starters and 19 ready Tutorial starters reached a verdict on desktop and emulated phone. The first lesson needed construction, which we played through separately. A new player's interpretation still needs a human check.

## 2026-12-17 · What survives a power cut?

[Play Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings&goal=1) · [Watch the interruption](recordings/pod-retry.mp4) · [Component review](art-service-review.md#the-interrupted-worker) · [Four goals](scripts/overnight-farm.md)

The Pod deck used to give three film orders identical boxes and hurry the press to completion before a power cut. RabbitMQ now shares the deck with the Job. Follow a marked carton from the rail to a GPU slot. A flag on the processor calls for hardware. Once the GPU is installed the flag moves to the key, where a toleration lets the Job use the reserved host.

Choose **Before**, **Requeue**, then **Retry** after a failed Spot run. At 4,999 ms the first job has 505 ms left on either lease. The host drops at 5,000 ms. The broker still holds the order, but the replacement must do all 4,500 ms again. The Spot workers delivered 3/6, while two or three workers on owned hardware delivered 6/6. These jumps follow one delivery ID. The journal records the planned finish separately from the release of the worker.

Carried the installation through all four goals into Mission relay. A [single spare slot](art/pod-spare-slot.webp) showed why another reader with a sidecar could not fit. At the next deadline the last kit stayed on its worker, four milliseconds short. A reviewer spotted the selection highlight washing out both warnings. It now leaves the rim clear.

Checked desktop, phone, rotation, pause, rewind and reduced motion. Repositioning the brief displaced the deck at 2.625×. After registering the header, 30 captures each held 11,500 uniform art pixels around the rack on the same grid as the sky. All 76 Campaign starters reached a verdict on both layouts. Renaming, reordering and changing the targets preserved the recorded work across 13 farm builds. A separate two-slot weather reader showed the same space warning on a one-slot host. With two slots and a taint, only the key warning appeared. Adding the toleration let it start.

## 2026-12-17 · When does a stamp count?

[Play The launch count](http://localhost:5173/campaign?chapter=launch-archive&goal=4) · [Watch the three installations](recordings/receipt-press.mp4) · [Mechanism review](art-service-review.md#the-receipt-press) · [Carry run](campaign-playtest-report.md#launch-archive-and-mission-relay)

A carton used to appear twice, once on storage and again on counting. The new paper reel advances with Kafka appends. A separate press marks a ClickHouse batch. Choose **Follow Stamp** on Dispatch, then use **First stamp** or **First batch** to find the actual operation on the service floor. Two more stamps arrive as the first 116 pass through the press. The green flag rises with 118 logged and 116 counted.

A second reviewer caught the unrelated build behind the magnifier during the jump. Station playback now keeps the press in view, hides that shortcut and returns to the same Dispatch lane. Tap Resume at Receipts. The first stroke gets 950 ms of viewing time at 1×. The clock and score still use the 7.25 ms trip.

Carried one installation through all six goals on desktop and phone. Entering Launch screenings cleared the stamp controls. Its first worker was blocked for lack of a GPU on both screens. Checked rotation, reduced motion, rewind and a second workload with eight rain readings. All 76 Campaign starters reached a verdict on both layouts. The journal preserved the same work under renamed and reordered puzzles and changed targets.

## 2026-12-17 · Five cars, two search times

[Play Back to standard](http://localhost:5173/campaign?chapter=blueprint-depot&goal=5) · [Watch three runs](recordings/depot-sql.mp4) · [Five-goal results](campaign-playtest-report.md#the-blueprint-depot) · [Sprite coverage](art-module-review.md#the-depot-reader)

One part has two uses. Drag it to SQL to match an incoming field or to the building to index that field. With both keys fitted and a five-row limit, the Nozzle index checks 20 and delivers in 68.75 ms. The Tank index checks 11 and delivers the same five in 59.75 ms. Sol has 65 ms.

A second agent found four seconds of apparent inactivity during a 1× replay. During Search rush PostgreSQL now counts completed checks under its own pilot’s name. At 86 ms the reader is on Rae while Sol’s boxes are arriving. Tap a marked car to seek to its verdict. The compact dial keeps the queue and cable visible.

Carried edits through all five orders, then opened Six launch crews on desktop and two phones. The general Call returned with the new installation. On a 390 px phone at DPR 2.625, changing the mission header used to shift the roof by one physical pixel relative to the sky. The shared roof now realigns when that header changes height. Checked play, pause, finish, resize and the scenario transition. All six samples at 146 ms kept 8,132 of 8,132 art pixels intact around SQL. A production run reached a verdict on all 76 starters on both desktop and phone.

## 2026-12-17 · Can four disks overwhelm one?

[Play The fifth disk](http://localhost:5173/campaign?chapter=fifth-disk&goal=3) · [Owner map at 1,204 ms](art/disk-queue.webp) · [Same instant on the service floor](art/disk-bank.webp)

Two identical vaults had hidden the reason a faster copy can delay a read. Both views now show four blue source drives feeding one orange drive. Tap the center disk to pause at a queue change. Each amber flag follows a measured wait. The tracked carton lands on a small roller bed so the write head stays visible.

| Installed plan | What happened | What changed next |
| --- | --- | --- |
| Four half ranges | 421 moves exceeded the 240 limit. | Taking just the first two moved 210, enough for the first goal. |
| Two half ranges | The largest disk held 125 more rows than the smallest. | Four 20% ranges moved 188 with a gap of 53. |
| Replay at 3 s | Only 60 rows had arrived. A reader later got k6 v2 and needed v9. | Replay at 9 s, check at 10 s and switch at 11 s kept the edits. |
| Same schedule, earlier rush | The switch missed the 9 s deadline. One read took 204 ms. | At 12 rows per 100 ms, commands at 6, 7 and 8 s passed. The center queue stayed raised from 1,022 to 2,892 ms. |

Independent review caught a phantom ejected carton during a refused command, a hidden revision plate and a flag that was easy to miss at 1×. A refusal now lights the alarm while both records stay visible. Tapping the spindle catches waits shorter than a screen frame. [Review and coverage](art-service-review.md#the-fifth-disk) · [Alternate win](scripts/fifth-disk.md#playtest-evidence)

## 2026-12-17 · Following a call across the platform

[Play Blueprint Depot](http://localhost:5173/campaign?chapter=blueprint-depot&goal=1) · [Watch three requests for the same three designs](recordings/depot-platform.mp4)

Sol needs the three newest cone plans for a standard tank in 60 ms. Leave PostgreSQL on Scan and change only the Call on Node.js. Watch how many boxes leave the vault and which designs arrive at the dock.

| Query | Fetched | Correct plans | Delivery | What the player sees |
| --- | ---: | ---: | ---: | --- |
| All rows | 12 | 3 of 3 | 85.25 ms | More rows keep the return path busy. Sol gets the right set late. |
| Newest three | 3 | 1 of 3 | 53.75 ms | The train is shorter. Two plans fit other tanks. |
| Match Tank, then take three | 3 | 3 of 3 | 53.75 ms | Teal plans 10, 7 and 4 reach the dock on time. |

The lesson is the difference between limiting results and filtering before the limit. The [query engine](../../app/src/lib/game/resources/query-line.ts) still charges for the scan and each return. The player can verify the cost on the lift, the cable and the rack. The rack, inspection drawer and receiving dock now retain each row’s actual cargo. Previously the dock repainted every cone red.

The same build missed all three longer requests in Search rush. A five-row limit and Tank index served all three. The extra index work then made two visits late during Refit the fleet. Removing the index got five of five. In Two parts must fit, stopping at three fetched rows left one customer short. Fetching five worked with either matching index and its corresponding predicate. Undo, reload, the service-floor dial and both wins were exercised at 360, 390, 1280 and 1366 CSS pixels wide.

### What changed

- [The open roof](../../app/src/lib/pallet/works/roof-yard.ts) registers nearby machines and the editable sockets on one deck. The view unfolds the working host and reframes its neighbors. The physical installation, wiring and playback are unchanged. The shared fiber router uses both dimensions of rectangular hosts. Each connection ends in a bolted optical receiver.
- The Intake elevator, Reply cylinders, vacant plates and rotating Turn cassette were rebuilt. A lift now masks the payload behind its angled rim. The shared local gallery follows the program visit, so the same nozzle no longer travels once per CPU operation. In Rae’s kit service the unedited empty tray bypassed storage and only one of three trips worked. Routing it through Call served all three. See [the component observations](art-module-review.md).
- The small front edge and caption track the current ticket. Select another building to inspect the same instant. With a configurable Call selected, the marked buildings set a destination or commit policy. Tested the cache and two-site controls by tapping the buildings on desktop and phone.
- Launch replays and Review room now identify a job by kind and key, keep its active ticket in view and distinguish a queue receipt from completed work. At 510 ms the HD #8 request had a receipt while the queue still held work. The second encoder was dark. Inspecting it kept the same replay time.

### Checks and gaps

Two browser runs through all 75 starter positions reached a verdict at 1366 × 768 and 390 × 844. This is a smoke check. Full playthroughs and per-asset observations are tracked separately. Reverse campaign traversal, renamed cards and changed promises left measured work intact for all 75 starts at seeds 17 and 7143. For the six recipe goals the altered promise is the individual delivery deadline. Their target count stays equal to the number of orders.

At 58 ms in Blueprint Depot, a CSS edge marker initially broke up to 118 of 8,132 sampled art pixels. Drawing the rim on the native raster left zero split blocks around Call, including the marker, at DPR 1.25, 2 and 2.625 before and after resizing. The sky and deck shared the same phase. Seeking 58 → 12 → 58 ms reproduced the same canvas in all six sizes.

On short screens or a zoomed-in deck, some controls and peers require scrolling. Check short landscape phones again. The service review sampled 26 building families across 17 chapters. Several failure and recovery poses still need independent observation.

## Next observations

- A reel can still be leaving the broker during the four milliseconds after its reservation. Check whether the blue cable pulse explains why the waiting count already fell, especially beside an export carton.
- At minimum zoom, check whether a first-time player can explain the pale punch under a museum ticket number before seeing the second origin read. The reviewer found the excess mark clearer than the first one.
- Carry the last Control room win into Flight computer. Can a player tell a crew waiting for its first token from one halfway through a reply? Check the GPU, return cable and dock together during an interruption. Compare the waiting cue with the Fast worker’s catch.
- On a short phone, pause a migration with the full goal open. Check whether the lower shelf needs a stronger scroll cue. Compare the map’s revision dials with the two-site registers at minimum zoom.
- On a later depot pass, try two SQL modules discharging to adjacent presses during a belt stall. Check the multi-inlet shadows and whether a new player can explain a full list by the amber bar alone.

### Desktop controls · December 17, 2026

At 1280×800 and DPR 1.25, Rae’s starter sent empty trays to Reply and met 1 of 3 promises. Selecting Call in the Empty diagram delivered 3 of 3 on the next run. Both drawings use the installed Filter casting. The floor picker and the diagrams edit the same output. Hover and keyboard focus highlight the belt path up to the next machine using the shared grid coupling rules.

The arrow sprites share the Filter’s pixel grid and the workshop’s 12×7 half-tile axes. Checked all four rotations at 1320×840 and DPR 2. Hovering an alternate exit showed the outlined arrow and highlighted the matching belt. Clicking the arrow committed that exit. Picking the installed exit closed the floor picker without resetting the run.

After moving Loaded and Empty onto their inlet corners, verified all four rotations at 960×620 (DPR 1.5), 1280×800 (1.25) and 1320×840 (2). The Filter stayed centered. In both diagrams the center of each arrow hit its corresponding input or destination. The label and the inlet arrow now share the floor picker.

The incoming pallet now uses the same raster as the arrow. Its visible center lies on the shaft axis. A second reviewer spotted a gap at the low tray, so the shaft now extends under the cargo. Checked pixel contact, clicked both pallets and checked all four arrow targets through four rotations at the three sizes above, 962×640 (DPR 2) and 1440×900 (1). Opening the editor kept the selected socket in place. The Tutorial construction strip and playback keys aligned at 960×640. The compact desktop sizing leaves the touch layout separate.

With 1px vertical and 3px horizontal key padding, repeated the five desktop checks and verified keyboard focus on the smaller Filter destinations. Home, Campaign, Scenarios, Filter, Tutorial and both factory art previews reported normal letter spacing. Sky prints showed no overflowing buttons at 960, 1280 or 1440px. The standalone sandbox redirected to Home, so its typography change was checked in source only.

The Filter editor showed no replay tickets at 960×600 (DPR 2), 1280×800 (1.25) or 1440×900 (1). Checked rotation, choosing directly on the floor, keyboard selection and Escape returning focus to the socket. At 1024×720 the two Calls in Launch replays showed their socket numbers. A resize to 390×844 kept the compact touch controls. Loops and long disconnected paths remain untested visually.

Checked storage selection in Six launch crews at 1366×768 and 1440×900 and cache policy in Museum at 1024×720. Checked the Campaign picker, Tutorial opener and Shipyard at 1280×800. The short laptop layout uses the title area for the action cue. Still to check with a new player is whether clicking a route name to choose on the floor is discoverable.

The Filter now shows the fitted machines on the exit keys. With labels off, a second reviewer could trace Loaded to Call and Empty to Reply, and distinguish the two Calls in Launch replays. The reviewer mistook two hollow squares for sockets. Replaced them with a dashed outline of a vacant tile and moved the selection check into the clear corner of each casting. Repeated the five desktop rotation and pallet contact checks. Hover, keyboard navigation, floor selection, closing and Labels worked. On the playable roof, extended the same route from a missing belt to the edge of the platform and back into an eight-belt loop. At each step the key, hover title and highlighted floor path agreed.

In Rocket kit service the initial route delivered one of three requests. Both reads reached Reply empty. Sending them to Call delivered both copies in 52.25 ms each. Checked the request strip, receipt list, failure, successful delivery and Customers. Names stayed in Customers. Changing the names, reversing goal order and changing the grading target independently preserved the recorded work. At 1320×840 and DPR 2 the seven and nine request strips fit in Six launch crews. Tab showed the operation and dispatch time for the last request. The same checks passed for Museum and the opening kit. The labeled assembly strip scrolls through five captions at a time.

The Filter condition selector sits above the two output diagrams. At 1280×800 and DPR 1.25, Launch replays showed Loaded, Preview and HD conditions. The Review Room used Final in place of HD. Rocket kit service kept its Loaded and Empty diagrams. Two launch sites showed Cone and Fins stamp conditions on desktop and at 390×844. On Cleared for flight, the original route met one of two deadlines. The cone stamp sent the approved kit through the Call that waits for both sites, while the fins went through the local Call. Both requests arrived on time. Selecting the fins stamp and swapping the exits also passed. A fixed build recorded identical events after renaming, reordering and regrading the goal.

### Practice controls · December 18, 2026

Compared The last nozzle in the standalone player with its Campaign practice entry. At 1280×828 and DPR 1.25, the standalone packet panel showed one selected order at a time while the toolbar showed the replay clock. Brief, Receipts and Related boards opened separately. The independent reviewer could follow the floor with the extra event readout closed and spotted the order timestamp ambiguity, so the initial packet now says “Order at 600 ms.” At 390×844 the controls fit without horizontal scrolling. Checked the same controls on The new nozzle and opened the Tutorial.

In Campaign practice, the MySQL button opened the four pickup checks directly. The starter completed 3 of 8 on time and returned two wrong records. The app read treated a competing hold as free. Selecting DB write made availability part of the write, and the buyer, hold ID and expiry checks made pickups follow the actual hold. The revised build completed all eight on time with zero wrong records. The same fitted build recorded identical events after changing the board metadata and the grading target.

The MySQL inspector in The last nozzle now groups reserve and pickup rules around the work they change. The diagram follows the incoming request through the rule to the hold receipt, part or refusal. A second reviewer could predict that Same counter would refuse a pickup at West after a hold at East. They also spotted that the two reserve timings looked like independent switches, so the selected timing now has a round marker while pickup checks use squares. On desktop and phone the inspector keeps the rule descriptions in view. The starter cleared 3 of 8, checking availability on write plus buyer, hold ID and expiry cleared 8 of 8, and adding the counter check cleared 7 of 8. The same fitted workload produced identical marks after changing scenario metadata and the grading target.

Pickup checks now keep the icons, short labels and enabled states visible. Definitions appear through the shared tooltip without resizing the inspector. Verified hover and leave, keyboard focus and Escape, Space to toggle, long press without changing the rule, and tapping outside to dismiss on a phone.

### Roof edge grips · December 18, 2026

The resize controls now use one ribbed grip drawn along each front edge. The reviewer found that the old arrows covered parts of roof sockets on the 4×6 Roof Study. In the new view, no socket center hit a resize control on the Study or Campaign museum. Tested at 1520×940 and DPR 1.25. On the Study, the original handler blocked enlargement. After resetting the handler, keyboard resize reduced 4×6 to 4×5 and dragging restored it. In the museum, keyboard resize grew the depth from 4×4 to 4×5 and dragging returned it to 4×4. Tested width growth and reversal at DPR 2. On the 390px touch layout the two 44×42px hit areas were reachable without covering socket centers. Checked the shared platform in the gallery and the width grip beside the SQLite mount in Campaign.

### Compact Node.js floors

The Everything app uses 29 native pixels between modular floors. Re-baked the short steel posts using the existing registered supports and aligned them to the roof surface. The upper sill casts a shadow within the lower floor sprites. The second reviewer could count each deck with labels ignored and pointed out the post caps extending past the sill. Re-registered the supports at the modular deck’s working surface.

Played a 4×4 three-floor stack at 1520×940 and checked a 4×5 stack at 420×900, both at DPR 1.25. The editable socket centers moved by 58 native pixels when two floors were added, the fitting survived reload, and one power cut took the whole host offline. The floor painter samples each Pod’s measured trace. Only the top deck has editable sockets. [One floor](playtests/node-platform/vertical-stack/one-floor.webp) · [Three floors](playtests/node-platform/vertical-stack/three-floors.webp) · [Phone](playtests/node-platform/vertical-stack/phone.webp) · [Host offline](playtests/node-platform/vertical-stack/host-offline.webp)

The matched hybrid model put the same batched handler on app-2 with one, two and three floors. Dev #198 improved from 324 ms to 307 ms with two floors as Pod CPU wait fell by 17 ms. A third floor left his reply at 307 ms. Two floors gave 1,930 timely deliveries compared with 1,898 on one floor. The third also gave 1,930. The host lease rose from $8/hr to $16/hr and then $24/hr. The shared test checks separate CPU admissions, a top floor finishing work while it drains, and loss of the full host.

### The spare nozzle · December 18, 2026

Played the first three goals on desktop through the Reservations, Parts desk and Refund worker controls. The same installation carried to the final goal, which passed on a 390×844 viewport at DPR 1.25. The Customers panel showed Rae once with two successful visits. The floor uses the same modem, Node.js platform, PostgreSQL vault, RabbitMQ and Celery models as the earlier boards. At 2,020 ms the Nozzle 18 drop and its caption agreed on the 390×844 and 1280×820 viewports at DPR 1.25 with the inspector closed. A frame-by-frame pixel-origin check during motion remains open. [Scenario and measured outcomes](scripts/nozzle-reservations.md)
