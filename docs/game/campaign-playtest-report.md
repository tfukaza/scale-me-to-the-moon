# Campaign playtest report

## Long-running campaign

The [conversion log](roof-conversion.md) covers the 20 installations and 95 goals. In each run below, advance with the same equipment after a win. Watch what happens to the customer. The builds are examples. The grader only sees the promised measurements.

[Sky prints](scripts/sky-prints.md#playtest) carried the same installation through seven Staff goals on desktop and phone. Print #864 exposed an old cache entry even when it came back in 38.73 ms. Growing the renderer fleet alone could never recover an unavailable uncached row. The [final installation](art/sky-1366-peak.webp) returned 177,755 of 179,438 crew requests within the rental limit.

[Stress tests and failure recovery](scaling.md) covers the paired traffic and outage experiments in Launch screenings, Mission relay and Moonshot.

### From a refused print to a second reader

In [One hot drawing](scripts/sky-prints.md#split-reads-between-two-tables), two API Pods and two renderers saturated A while B stood by. **Trace refusal** at the SQL queue peak found print #26. Turning on **Split reads** for the renderers alone returned the same crew’s blue fins through B in 80.1 ms. Deliveries rose from 157 to 756 of 756 for 5.20 credits. Replayed at 1366 × 768, 390 × 844, 320 × 640 and 568 × 320. Tapping B from a trace now fills the empty second socket by default. The saved program survived reload.

With both services alternating, a change of read order returned an orange drawing to crew #432 who requested blue. Keeping A first passed all 864. After A lost power, B took the surviving traffic and 874 crews missed out. One second of renderer RAM recovered all 2,268. Sharing just the in-flight read also passed with 2,266. Two seeds, a renamed and reordered contract and a cable extended from six to 26 steps preserved the 4,429 measured flights at 4 ms each. Lowering the budget to three credits changed only the verdict.

On **The broadcast** the first sampled SQL refusal near the peak was #249. The slot was 107.6 ms away with 82.9 ms left to wait. With 68 API Pods and 68 renderers, extending RAM from one to 30 seconds returned orange in 38.7 ms. All 53,828 were delivered. In the final goal, moving #58,664 to B still left its 136.2 ms API wait. Both tables refused it. A separate run carried the sharing clip through all seven goals to 127 API Pods and 127 renderers, serving 179,100 of 179,438 for 401.92 credits.

### Moonshot · Why are the Pods pending?

In [Sold out](scripts/moonshot.md#follow-a-missing-drawing-through-a-refit), H9 refused #3120 at 6,603.17 ms. **4 pending** now finds H13, a sold-out rental. Following its boot and Pod startup showed its first delivery at 17,019.36 ms, three seconds after the surge. Back at the refusal, increasing reservations from four to eight let H9 deliver #3120 in 19.36 ms. The fleet recovered 1,068 misses at an extra 1.76 credits.

At the power cut, four zones with Warm 8, Reserve 32, Base 48 and Max 64 showed twelve pending under both host limits. At Limit 48, twelve hosts were offline and the shift served 86.84%. At Limit 64, twelve replacements were booting and the shift served 97.26%. In a separate run a second zone rescued #11321 on H25 in 28.23 ms, but the fleet still missed its target. A single recovered crew and a passing fleet are different observations.

Verified from Fleet contract through six goals into Sky prints on desktop and phone, including a smaller reservation plan, Undo, reload and keyboard replay. A second playtester caught the distinction between a ready Pod and its first reply, and an offscreen action on 568 × 320. Rechecked both plus 320 × 568. Seeds 39 and 7143 preserved the dispatch, admission, outcome and rent logs across compact and spread-out hosts. All 24,732 or 25,800 flights took 4 ms each. Renaming and moving the contract preserved the run. Changing targets alone changed only the grade.

### Follow one crew on one platform

In [Assembly shift](scripts/assembly-shift.md), the sorter looked empty at closing, yet the fifth kit, Bo’s, missed by 152 ms. **After Rae** found Rae still using Pod 1 at 8,075 ms. **Cable** found Bo halfway to that Pod at 8,078. The receipt separates 1,076 ms waiting, 4 ms in transit and 6,920 ms of work. Fit a fifth two-slot worker on H1 and Bo’s kit ships at 14,076 ms. On the earlier burst, ten four-slot requests left eight Pods pending. Narrowing the workers to one slot shipped all ten.

All four goals ran on the main platform at 1366 × 768, 390 × 844, 320 × 568 and 568 × 320. A second player picked Sol, Kai and Sol again from the physical cartons without advancing time. A touch preview used to shift two slots to one under a stationary finger. Fixed the preview height and rechecked the 44 px alternatives. On short screens, scroll for replay stops. Playing the crew name brings the machines back into view.

Across 200 runs with seeds 39 and 7143, moving H1 preserved all 736 four-millisecond pickups. Renaming, reversing and regrading preserved the journal. [Launch screenings](scripts/overnight-farm.md) carried the installation through all five goals. We followed the same film through a change of host. Film #5 waited 17 s on Spot and shipped at 11,504 ms on owned capacity. Five forced interruptions on a separate workload ended the last attempt at 10 s, with 4,000 ms queued, 20 ms in flight and 4,980 ms of service. The worker took a different job while the first customer still waited for a reply.

At [the blueprint depot](#the-blueprint-depot), inspecting PostgreSQL now leaves the same SQL machine, cable and results in place. Sol got rows #10, #7 and #4 in 90.5 ms after fetching twelve. Asking PostgreSQL for the newest three tank matches cut that to 52.25 ms. Adding the index cut it to 43.25 ms. Both qualified. Replayed all five goals, Undo, reload and the transition to Six launch crews on desktop and phone, including a rotation mid-shift. Across 180 query and index combinations, changing the grading target alone preserved the work.

In [Launch control](scripts/junior-scenarios.md#launch-control-on-one-platform), should Nova rent H2 early or let a pending Pod start it? The six shifts now use the working platform. At 6,000 ms a tap on a booting H2 used to jump to read 641. Now **Next change** keeps the failed read 321 in view as the host boots at 9 s and the Pod becomes ready at 10 s. **Next read 641** explicitly follows the new arrival at 10,004 ms. With two copies spread across warm hosts, the same #321 got Sky in 19.36 ms. The control-plane events stay out of application traces.

The first shift separates admission from waiting. Read 39 waited 178.48 ms and made its deadline. H1 refused #40 after 4 ms. Adding the second Pod preserved the cursor at 2,264 ms and showed #40 in service. Its reply took 11.36 ms of CPU and 8 ms on the wire. In the finale, four base Pods served all 3,720 reads but cost 5.68 credits. Renting H2 from 1 to 26 s kept all 3,720 and cost 5.52 against a 5.60 limit.

Replayed Assembly shift → Launch control → Recovery line with mouse, touch, keyboard, rotation, Undo and reload. A second player set the rental to 4–16 s without scrolling for the handles and served 99.93%. The four seat-check practice shifts also ran in place. Checked 89,506 dispatches including an unrelated library service, a wrong revision and a host cut during a queue. Renaming, reordering and regrading preserved the work. Compact and spread layouts on two seeds kept all 112,542 measured cable crossings at 4 ms each. On 568 × 320 the slot explanation scrolls into view. The H2 label can cross the bright moon there, a contrast issue for the art pass.

### Launch screenings · Who lost work?

In [Launch screenings](scripts/overnight-farm.md#six-film-masters) the player decides whether to risk a cheaper host. Adding a GPU cleared the hardware block. The Job still needed a toleration for the reserved host. Three eligible Spot Pods delivered three films. Film #4 waited 17,000 ms without starting. **Orders → Before → Requeue** followed a different film, #1, which lost 3,996 ms of work. With Owned, two or three Pods shipped all six for 6.80 credits. A later cut made Spot viable again.

Keep that installation. Share the Node.js slots between readers, an export worker and logging. With a five-second schedule, kit #10 missed by the 4 ms it spent on the cable. With a resident worker the same kit reached the worker at 16,008 ms and shipped at 18,008 ms. The last shift delivered all 3,400 drawings but lost 200 logs. [Follow read 1398](scripts/overnight-farm.md#a-missing-second) to compare the cost of protecting each Pod. With five slots the same read waited 179.09 ms and 376 other calls were refused. Seven slots kept every reply and log for 7.96 credits.

Played all five goals into Mission relay on desktop, portrait and short landscape screens. Replayed the transition from Launch archive on desktop and phone. The Worker eligibility tutorial and both practice boards use the same platform. A second player found the missing log and the retry independently. **Locate** used to leave the return shortcut offscreen. **Orders** now stays beside replay. Switching between film #5 and read 1398 held the cursor at 9,004.36 ms. The worker count includes every consumer, even when the only active job is an export.

Across 648 installations per shift, 36, 12, 6, 1 and 1 passed. Of the previous winners, 4, 6, 0 and 0 carried through unchanged. Moving the machines, renaming and reversing the goals or changing only the target preserved the recorded work. Rewinding and advancing the mixed workloads preserved the counts at 27,200 reply checkpoints. At 320 checks around handoffs, queued, moving, working and shipped packages accounted for every order. A separate workload with two drawing revisions returned four correct and four stale replies. Logging a reply did not make its contents correct.

### Launch archive · What does a receipt buy?

[Launch archive](scripts/launch-archive.md) now keeps all six goals on the service platform. **Orders ↓** follows a ticket to the machine that delayed it. Rewind Model 67 to its arrival at Node.js A at 2,764 ms. Model 265 holds the processor. A faster app cuts the read from 274 to 155 ms. A wired RabbitMQ and two FFmpeg slots cut it to 59 ms for the same $43.64/hr. The unwired installation still takes 274 ms. With no workers the queue takes all eight orders and stores none.

At close in the last shift, nine accepted orders remain unfinished. Four are queued, four are encoding and Model 982 has 0.43 ms left on the S3 write. Increase four worker slots to six while paused on the crew receipt. The same offer is still waiting for its reply at that instant. Finish and it reaches S3 in 903.07 ms. All 167 acknowledged builds finish. Seven other offers failed before a receipt.

A second player questioned the [104 outstanding stamps](#launch-archive-and-mission-relay) in a passing run. The counter now shows their age, and an overdue entry in any log can fail the promise. In a mixed workload, 119 direct updates hid 120 stranded stamps behind a 0.1 s result. The same traffic now reports 23.934 s and fails a 10 s limit. A separate host outage left 19 of 240 uncommitted. Later batches could not erase the oldest gap.

Played Recovery line → Launch archive → Launch screenings at 1366 × 768, 390 × 844, 320 × 568 and 568 × 320, including Undo and reload. Checked touch, drag, keyboard and reduced motion. Rotating the phone at quarter speed kept offer 166 and its 27,665.92 ms receipt in view. Across two seeds and 2,524 build offers, timing and customer outcomes held through the measurement change. Compact and spread layouts matched across 8,402 upload and storage hops. Renaming, reordering and changing only the targets preserved the work. A separate render queue cleared a 4,667 ms preview wait when a second worker joined.

### The fifth disk · Who waited for a read?

[Play from the first shift](http://localhost:5173/campaign?chapter=fifth-disk&goal=1) · [Read the script and measurements](scripts/fifth-disk.md#playtest-evidence)

The ownership rail now surrounds the real Node.js router. Both vaults share a row. The first two shifts expose just the markers. Moving from 421 to 211 transfers passed the first promise but left a gap of 134. Four 20% cuts moved 188 with a gap of 53. The same k9 ticket took 28 ms on either route. A second player found a tap on Node.js could change a marker. Moving the inspector hit area to the center separated the two actions.

In **Moving day**, Replay fired at 3 s with 60 of 188 rows present. The last row arrived at 7,242 ms. At 8,030 ms Rae got v2 of k6 and needed v9. Jumping to the next edit left the delivered v2 intact. Replay, Check and Switch at 9, 10 and 11 seconds served her v9 from disk 4. Increasing the copy rate instead served v9 from disk 5. **Orders ↓** keeps a matching read or transfer selected while the player edits the installation.

In **An early launch**, a verified switch before the 9 s rush used to clear the timing target on every balanced layout. The new workload sends 18 then 27 reads per 100 ms. Four 20% cuts with a fast copy yielded 91.73% on time. Sol’s correct v14 spent 176 ms waiting, 14 in service and 16 in flight. Turning off the first marker reduced the wait to 66 ms and raised the total to 98.12%. On another layout, slowing the copy protected readers during the snapshot and raised timely deliveries from 94.80% to 96.50%. Both solutions use the same disk queues and measured deadlines. A win on the earlier workload no longer clears this shift.

The shared trace now distinguishes waiting, service and the return path when a shift closes. One reply reached the last hop at 29,996 ms. Its 30,000 ms arrival fell exactly outside the shift, before the deadline. That run returned 2,839 of 2,840 on time, or 99.96%. A separate three-disk catalog moved 28 of 120 records and replayed one edit. Tightening its deadline from 30 to 29 ms changed 151 timely responses to zero with the same 240 reads. Changing cable length, names, goal order, socket order or grading thresholds preserved the measured work.

Played Two launch sites → all four shifts → Assembly shift on the production build at 1366 × 768, 390 × 844, 320 × 568 and 568 × 320. Checked real drag previews, keyboard stops, touch, reduced motion, resize, command jumps, Undo and reload. Turning off the fourth marker changed the active stamp from k6 to km. The missing k6 read stayed unmatched until Undo brought it back. Replayed the Tutorial worker lesson, Launch archive into Launch screenings, the Fleet contract handoff through Moonshot, and Sky prints including the 1,700 wrong replies and the 10,508/s peak.

**Next playtest.** [Fleet contract](http://localhost:5173/campaign?chapter=fleet-contract&goal=1) still separates reservations and purchases from the physical hosts. On day 91 the starter supplied 9 of 16 lots. Booking 12 extra hosts six hours early left 14 hosts ready but still only 18 Pods running at hour 1. Ten more Pods came online at hour 2. The 180-day result rose from 99.68% to 99.76%, still below 99.8%. Raising the warm floor from two hosts to four reached 99.82% within budget. Can a player follow this shortage, compare bookings and inspect the price at the same hour without opening a second view?

### The launch uplink · Did a larger buffer help Crew 4?

[Start with the dock](http://localhost:5173/campaign?chapter=launch-uplink&goal=1) or [try the two branches](scripts/launch-uplink.md#author-notes). All four goals now keep the fiber entrance, programmable Node.js roof and PostgreSQL together. Follow a ticket by crew, action and time. The equipment changes and Undo keep the selected submission at the replay cursor. An edit after Finish parks the new run at zero with the same submission selected.

| Change on the installed route | What the crew saw |
| --- | --- |
| Finish → Watch dock → raise the send buffer from two to four | Crew 4’s refusal at 36 ms becomes a 36 ms queue, 24 ms send and 4 ms crossing. Its receipt takes 111.33 ms against 85. Crew 8 still cannot send. |
| Fit the 12 ms adapter, then a second CPU | Crew 4 now succeeds in 78.67 ms while three others lose their kits at Intake. With two CPUs all ten succeed and Crew 4 takes 52.33 ms. |
| Keep that build for eight simultaneous saves | Four cannot send. Eight places admit everyone, but the last trip takes 136.33 ms against 130. At 6 ms two miss Intake. Two rack places deliver all eight in at most 126 ms for 25 credits. |
| Cut spending to 23 credits and allow 150 ms | The same 136.33 ms trip now qualifies. The 12 ms adapter with two CPUs costs 21 credits with the rack or 19 without it. |
| Mix saves with old and new pickups | The 21-credit route meets six of twelve promises. Even four CPUs and the faster adapter on the straight route meet only eight. Two Calls to one table clear all twelve for 27 credits. |

Two counterexamples made the last goal worth keeping. With a two-place dock, Crew 2 gets v1 in 88.33 ms at its +48 pickup. **Trace refused save** finds the failed replacement at zero. **Customers** still distinguishes the original pickup at the same instant. With the split one socket left of the [example](scripts/launch-uplink.md#author-notes), all twelve arrive on time but Crew 4 gets v2 too early. **Trace earlier commit** follows journal order at 85.33 ms. Moving the split right delivers v1 on that pickup and v2 on the next.

Played Launch replays → all four goals → reload → The review room on desktop and touch. A second reviewer caught the bottom bar covering the newly revealed cause on short phones. Rechecked the link, return trip, contact stepping, keyboard focus, pause, zoom, rotation and Undo. Refit matched 6,156 offers across 648 measurements. In a separate 486-build sweep, 13,023 cable crossings took 4 ms each. Changing labels, pin order with matching values, grading targets or platform spacing preserved machine work. Museum tickets still returned v1 fins when v2 was due. Only the measured returned edition travels back.

The production build also passed Two launch sites → The fifth disk → Assembly shift on desktop and phone. Separate browser checks covered the Tutorial, overnight traffic, Launch screenings, Launch control, Fleet contract, Moonshot and Sky prints. Both shared test suites passed. The client clock now closes a local rejection immediately. A silent remote drop leaves the customer waiting until their own deadline. In the independent workload a later, unrelated request extended the shift to 637 ms while the first caller still timed out at 120 ms.

**For the art pass** · Try the opening shift with a 12 ms adapter, one CPU and no rack. A loaded save reaches a full intake. The flight has a part and edition, but `payloadLight` in `flight-trace.ts` suppresses the payload color for drops. Check that the incoming pulse carries the part right up to rejection. An address-only pickup stays neutral. This pass leaves the artwork unchanged.

### Everything app · Which Node.js server should take the next call?

[100-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [60-building lab](http://localhost:5173/workshops/launch-grid?size=60) · [Desktop screenshots](playtests/node-platform/README.md) · [Module capability review](node-platforms.md#application-logic-review)

**Can the customer use the result?** On the hybrid 100, send the first Call on app to the primary. Removing Reply at socket 6 strands [#85](playtests/node-platform/17-broken.png) after 134 ms. The query took 100 ms and the customer received nothing. Put a Filter there, rotate it, point Yes at socket 10 and fit Reply. [Pinned replay](playtests/node-platform/18-repaired.png) returned the expected v1 in 155 ms, with 37 ms on the Pod, 18 ms in transit and zero queue wait. The branch survived reload. Returning directly was another valid design. The default Redis miss path took #25 to that writer in 172 ms. The warm path returned #2365 in 47 ms.

| Same 30-second workload | Timely and correct out of 2,406 | Stale feeds |
| --- | ---: | ---: |
| 60 on site | 1,859 | 457 |
| 60 hybrid | 1,824 | 450 |
| 100 on site | 1,862 | 457 |
| 100 hybrid | 1,781 | 447 |

**Which store did the Call reach?** With all readers offline, a saved traffic split silently redirected a fitted Replica Call. Removed the implicit fallback. On the hybrid floor #25 now fails at 23 ms without a query. Binding the same Call directly to the primary delivers the same ticket in 154.35 ms.

**When should a new host accept requests?** A detached app received no traffic. On the hybrid 100, connecting its gateway first sent 190 requests into a host without dependencies. Search #69 failed in 23 ms. Connect the dependencies and the same search succeeded in 47 ms. The added host handled 191 calls, 157 timely, 32 stale and two late. Timely service rose to 1,817. On the 60-building site, adding a wired host reduced the total to 1,851. Moving either host to the other end of the site left every receipt identical.

**A full page can still be stale.** A reviewer tried replying when three posts arrived and consulting the writer for shorter pages. On the 60-building site 374 feeds were still stale. #446 received 3, 2, 1 while entitled to 6, 5, 4. Reading every page at the writer eliminated stale pages but 37 calls timed out. The expected page is frozen independently at request time. Check the publication receipts alongside the reads, since saturating a writer can also delay or prevent posts.

See the [last-seen follow-up](#everything-app--the-reader-who-already-saw-a-newer-post) for the staged starter and the revision Filter.

**Verification.** Advancing 18 times with Next module and finishing normally produced identical receipts and totals. The 60- and 100-building hosts retained exact socket targets after placement and reload on desktop. All 95 Campaign starts replayed in reverse order. Renaming a kit shift and raising only the target from three to four left its events unchanged. All 36 freely editable Campaign goals had passing designs on sixteen sockets. Forty-one compatible wider save layouts cropped back to the same runs. Wider circuits that cannot fit keep compatible bindings on the starter and are measured again.

### Everything app · How much roof does a handler need?

**Add room for a second feed route.** On hybrid 100, expand the first app from 4×4 to 4×5. Before adding a module, all 2,406 responses match the original run, including timing, cost, and failures. The next row is only room for fittings. [Drag preview](playtests/node-platform/resize/dragging.png)

Use the extra row for a Call to the post writer. After the inbox returns, have the Filter reply to a complete page or reach the writer for a short page. The baseline delivered an empty inbox page to #55 in 47 ms. The [pinned replay](playtests/node-platform/resize/feed-fixed.png) returned the expected post 1 in 188 ms. The new route spent 64 ms on Node.js, 24 ms in transit and 100 ms querying the writer. The expanded build delivered 1,786 of 2,406 timely correct responses, up from 1,781. #451 still received stale posts 3, 2, 1 while expecting 6, 5, 4. There were three results in both cases. On the 60-building single-site floor, the same branch lifted the total from 1,859 to 1,862.

**Fit a separate compact design.** Refit the read handler to Call the primary directly, remove its cache fallback, and shrink to 3×3. [After reload](playtests/node-platform/resize/compact-work.png), #2365 delivered the correct v6 at 154.35 ms. The compact handler had the same Pod slot. A reviewer widened the 4×4 starter to 5×4 and refitted its cache path. Four milliseconds of CPU time from one extra belt and a later queue wait pushed two additional reads beyond the deadline. #2209 took 202.57 ms, up from 193.57 ms.

**Verification.** All three lab layouts sampled had identical response measurements after growing by an empty row. Reloading a mid-shift engine checkpoint produced the same subsequent receipts. The desktop production checks used pointer drags at fractional pixel density, an invalid footprint, Undo, and saved builds. A blocked widening now selects the rim Call that needs refitting. Escape cancels a drag before release. Two shared tests compare an unrelated compact library lookup and check that resizing keeps the existing socket positions and cable edges aligned.

### Everything app · The reader who already saw a newer post

The starter now has one host piloting direct feed reads while the rest serve the live inbox. Eight recurring readers carry the newest post they have actually received for that feed. Their next ticket carries that minimum. The expected page still comes from a separate publication history at the ticket’s opening time.

In the hybrid 100, view **Older feed page**, then follow an **Earlier read** to see where the reader learned the newer revision. Rae’s request #456 got posts 7, 6 and 5 from the writer through app-6 in 147 ms. Later, #595 reached app and found posts 4, 3 and 2 in the inbox. The **Three posts?** Filter saw a full page and returned it in 55 ms. Switch the same Filter to **At least last seen?** and keep the two belts in place. The No belt sent #595 to the writer and returned posts 8, 7 and 6 in 188 ms, within the 200 ms deadline. [Earlier read](playtests/node-platform/revision/earlier.png) · [Stale full page](playtests/node-platform/revision/stale.png) · [Pinned replay](playtests/node-platform/revision/fixed.png)

| Hybrid 100, 29 feed requests on app | Timely and current | Older than reader had seen | Stale overall | Correct but late |
| --- | ---: | ---: | ---: | ---: |
| Three posts? | 5 | 16 | 24 | 0 |
| At least last seen? | 9 | 0 | 9 | 11 |

A first visit has no minimum. Rae’s first page at #55 still came back empty while post 1 was due. Sol received post 2 again at #307 while post 5 was due, which also cleared the minimum. And the fresh page for #829 came back at 202.06 ms. The last-seen Filter prevents the observed regressions on this host at the cost of extra queries, and the player can wire a separate size check if short pages are also unacceptable.

The total timely score across all services changed from 1,814 to 1,816. The same two variants measured 1,894 and 1,904 on the single-site 100, 1,904 and 1,922 on the single-site 60, and 1,829 and 1,856 on the hybrid 60. Reopening at 8.6 seconds with requests in flight reproduced all later replies and reader observations. The independent desktop review verified the earlier read and pinned replay. The shared engine test also routes catalog editions using an unrelated reader’s minimum, including a stale edition and an empty first visit.

The [next shift chained the checks and deployed the handler to selected hosts](#everything-app--which-hosts-should-query-the-post-writer).

### Everything app · Which hosts should query the post writer?

Start at the hybrid 100 with the same 18 Node.js hosts and 2,406 offers. On app, put **Three posts?** after the inbox, then put **At least last seen?** on Yes. Join the two No paths at the Call to PostgreSQL. A short page goes straight to the writer. A full page still needs to clear what the caller already saw. Request #55 got its first post in 188 ms. Rae’s #595 passed the first Filter with three older posts, failed the second, and got posts 8, 7, 6 in exactly 200 ms. With only the first Filter, it received 4, 3, 2 in 55 ms. #829 got the correct newer page in 202.06 ms, including 2.06 ms of waiting. [Fitted belts](playtests/node-platform/rollout/two-filters.webp) · [#595 turns toward PostgreSQL at 8.090 s](playtests/node-platform/rollout/live-diversion.webp) · [Both decisions on #595](playtests/node-platform/rollout/request-595.webp)

**Carry handler** fits the selected endpoint on another Node.js roof. It can extend a destination if the footprint and its other edge fittings permit it. Choose the physical host or use **Find service** to reach a distant one. Leave the destination’s other endpoints, cables, and Pod capacity in place. The next request admitted there takes the new circuit. A request already on its roof finishes on its admitted circuit. At 10 s, copying the pilot to app-2, app-3, and app-5 raises the live run to 1,828 timely. Restarting with all four already fitted yields 1,839, because the early traffic uses the new route too.

| Fitted before the hybrid shift | Timely across all services | Timely feed replies | Stale feed replies | Correct but late feed replies | Posts pool timeouts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Starter | 1,809 | 35 | 420 | 0 | 0 |
| Pilot app | 1,819 | 47 | 391 | 13 | 0 |
| app, app-2, app-3, app-4, app-5, app-7 | 1,857 | 90 | 259 | 92 | 0 |
| Every on-premises host | 1,896 | 133 | 101 | 221 | 0 |
| All 18 hosts | 1,828 | 71 | 0 | 349 | 24 |

In the all-host run, writer wait on successful fallback calls reached 141.67 ms at p95, compared with 31.50 ms on the six-host design. **Follow pool timeout** on posts found Jo’s #1703 on app-11. It spent 135 ms on the network, 64 ms on the roof and 150 ms waiting for a pool connection. It never reached query service. Reserving three ready copies per cloud host in a controlled engine run added only three timely responses and left all 24 writer timeouts. [Six hosts](playtests/node-platform/rollout/six-hosts.webp) · [Writer at close](playtests/node-platform/rollout/writer-queue.webp) · [Jo’s route](playtests/node-platform/rollout/request-1703.webp)

Desktop production play covered the six- and 18-host runs, the live fit at 10 s, duplicate placement, Escape, Undo and save/reload. The same 4×5 handler copied to a second host and survived reload in the 60-building hybrid and both single-site floors. An independent player copied via both the floor and the finder. Bo’s #56 kept the old inbox route when the install changed at 739.77 ms, and the next request #110 used the post writer. The shared engine test repeats the old and new admissions in a small unrelated installation and restores both from the same in-flight checkpoint. All hybrid outcomes remained identical when the pilot moved from (1,280, 208) to (160, 880), with the same cable latencies. Reload starts a new run with the saved installation. To compare another live rollout, repeat the fitting actions at the same cursor.

The [next playtest separated query capacity from replication lag](#everything-app--jo-reads-from-a-local-replica).

### Everything app · Jo reads from a local replica

Keep the same hybrid traffic and pin Jo’s request #1703 from the post writer’s timeout. The prepared comparison floor adds one full-size PostgreSQL follower for 101 buildings and keeps the same 18 Node.js hosts. Five cloud hosts still handle their other endpoints. Remove Open feed from those five, then bind the on-premises feed Calls to **Replica**. Jo lands on app-15. Its existing headline replica follows a different dataset, so this ticket fails in 23 ms until you wire the app to reader-6, which follows posts. [Wrong dataset route](playtests/node-platform/replica/jo-unwired.webp)

The same real cable and read return posts 18, 17, 16 in 147 ms under periodic replication. Jo’s independently recorded request needs 19, 18, 17. **Stream commits** on both followers delivers the correct page at the same 147 ms. It uses 18 ms of network, 29 ms on Node.js and 100 ms of query service, with no pool wait on that ticket. The write still commits on posts. Each follower serves from its own applied copy and has its own two-connection pool. The simulated stream applies a new snapshot 20 ms after its cable transit, with the periodic copy available to recover missed updates. [Fast stale reply](playtests/node-platform/replica/jo-batch.webp) · [Correct reply](playtests/node-platform/replica/jo-local-stream.webp)

| Hybrid comparison | Timely across all 2,406 offers | Timely feed reads of 465 | Stale feed reads | Post writer pool timeouts |
| --- | ---: | ---: | ---: | ---: |
| Previous all-host writer fallback | 1,828 | 71 | 0 | 24 |
| Two local followers, periodic copies | 1,808 | 8 | 455 | 0 |
| Two local followers, stream enabled | 2,263 | 463 | 0 | 0 |
| Stream enabled, writer-to-reader-6 cable cut at 10 s | 2,085 | 285 | 178 | 0 |

The cut leaves reader-6 online and its query pool available. Jo still gets a reply in 147 ms, but it contains posts 10, 9, 8. Its inspector shows the replica 19 posts behind at close. The two remaining misses with both streams healthy were admission refusals on app-2, tickets #940 and #1052. [Jo after the cut](playtests/node-platform/replica/jo-replication-cut.webp) · [Replica’s applied state](playtests/node-platform/replica/follower-behind-after-cut.webp)

Controlled engine comparisons used the same demand. A cloud-local streaming follower made Jo’s data current but still took 217.11 ms because the request crosses the WAN on its public route. Splitting on-premises reads between one streamed follower and the writer reached 2,260 timely overall with three late feed replies. Sending all those reads directly to the writer reached 2,067 and incurred 35 writer pool timeouts. Moving reader-6 from (2,032, 1,136) to (208, 112) on the same platform produced identical replies and timings.

Reconnecting the same replication cable at 20 s caught reader-6 up by 21 s and lifted that live run to 2,145 timely. Jo’s earlier stale receipt stayed in the record. Desktop production covered replay and save/reload on the 101-building comparison and a replica refit on each 60- and 100-building single-site and hybrid floor. [Live catch-up](playtests/node-platform/replica/live-catchup.webp) An independent player reproduced the route on the original 100-building hybrid with only app and reader-6 refitted, following Jo’s #2377 from a missing cable to a stale and then correct 147 ms reply. The small engine contract also restores a pending replication apply and verifies that severing its wire leaves the other copy behind.

The [outage playtest compares the same feed request with a wired spare and a fitted fallback](#everything-app--a-dead-reader-and-a-stale-reader).

### Everything app · A dead reader and a stale reader

Keep the 101-building hybrid with two streaming on-premises followers and pin Jo’s #1703. Power off reader-6 around 10 s. With a single usable feed cable, app-15 refuses Jo in 23 ms. Connect app-15 to the warm reader-274 as well and repeat. The same request returns the right page in 163.67 ms, including 16.67 ms of queueing on the spare. The app still calls **Replica**. Its other compatible cable supplies the reachable reader. [Lost reader](playtests/node-platform/refusals/jo-reader-dead.webp) · [Warm spare](playtests/node-platform/refusals/jo-warm-spare.webp)

As an alternative, enable **Refusal to Miss** on app-15’s Replica Call and run its Miss belt to one **Primary** Call. The failed lookup goes directly to the local return lift with zero reader transit. The writer delivers Jo’s posts 19, 18, 17 in 174 ms. A server-side pool refusal returns as an actual reply over its cable and consumes the time already spent waiting. A packet lost while crossing a cable still fails. A successful empty page leaves through Hit. The receipt names the refusal and shows only the machines reached. [Pallet leaves Miss for the writer at 19.468 s](playtests/node-platform/refusals/live-refusal-turn.webp) · [Fitted writer fallback](playtests/node-platform/refusals/jo-primary-fallback.webp)

| Hard outage after 10 s | Timely across 2,406 offers | Timely feed reads of 465 | Jo’s #1703 |
| --- | ---: | ---: | --- |
| No spare route | 2,079 | 279 | Refused in 23 ms |
| App-15 also wired to the other follower | 2,106 | 306 | Correct in 163.67 ms |
| App-15 with one Primary fallback | 2,102 | 302 | Correct in 174 ms |
| All affected hosts share that already-busy follower | 2,074 | 274 | Correct in 279.97 ms |
| Fallback fitted across the local bank | 2,221 | 423 | Correct in 174 ms |
| Separate warm reader for the affected bank | 2,262 | 462 | Correct in 147 ms |

The first three outage runs were played on the production desktop floor. A compact 4×4 variant also routed a refusal on the 60-building hybrid and both single-site floors. The last three rows are controlled engine comparisons with the same offer schedule. Sharing the busy follower caused 27 pool timeouts there. The local bank’s writer fallback made 32 writer queries wait and 39 feed replies arrived late. The dedicated warm reader added a full-size PostgreSQL building with its own pool.

Cut only the replication cable at reader-6. Jo still gets a successful reply in 147 ms, with posts 10, 9, 8. **At least last seen?** sees that Jo already received post 19 and takes the No belt to Primary. The response is now correct and arrives in 297.97 ms after doing both queries. With the spare wired, isolate app-15’s cable to the stale reader in the same live shift. Jo gets the correct page in 171.67 ms, including the guard and the spare’s wait. [Older page on Hit](playtests/node-platform/refusals/jo-quiet-stale.webp) · [Correct page after the deadline](playtests/node-platform/refusals/jo-guard-late.webp) · [Stale path isolated](playtests/node-platform/refusals/jo-stale-isolated.webp)

An independent player reproduced the refusal and the successful empty-page path on a single 4×4 roof. The shared engine test checks a headline read on a separate installation, then a feed refusal that crosses the replica’s reply cable. Severing that cable during the attempt leaves no reply to route. Relocating the warm follower on the same site preserved every crossing and receipt. The copied circuit, replica cables and refusal setting survived reload.

The [spare handoff playtest](#everything-app--when-should-the-spare-take-reads) compares a planned drain with repairing a power loss.

### Everything app · When should the spare take reads?

The 102-building hybrid adds a dedicated full-size PostgreSQL spare with its own two-connection pool and cables to the affected Node.js roofs. Hold new reads on the spare while it copies posts. Around 10 s, release that hold and hold the original reader. The original finishes requests it already admitted, and both readers continue applying commits. Powering off the original at the same time interrupts one extra request. [Ready spare with reads held](playtests/node-platform/spares/warm-ready-held.webp) · [Jo’s reply after handoff](playtests/node-platform/spares/warm-jo.webp)

| Setup and change around 10 s | Timely across 2,406 offers | Timely feed reads of 465 | 30 s lease cost |
| --- | ---: | ---: | ---: |
| Ready local spare, planned handoff | 2,263 | 463 | $6.2667 |
| Ready local spare, original loses power | 2,262 | 462 | $6.2667 |
| Installed local spare, writer cable connected at power loss | 2,257 | 457 | $6.2667 |
| Local spare built and wired at power loss | 2,257 | 457 | $6.2472 |
| Ready cloud spare reached over the WAN after power loss | 2,043 | 279 | $6.2667 |

Nia’s first diverted request, #745, returns the correct page in 147 ms with the ready local spare. The same request is refused in 23 ms while the newly wired spare waits for its first copy. The first eligible request reaches that spare at 10.814 s. Jo’s later request #1703 succeeds in 147 ms on either local spare. On the cloud spare, it returns the right page in 212 ms against a 200 ms deadline, including 78 ms of network and 5 ms of pool wait. Even Nia’s cloud read with an empty pool takes 207 ms. [First copy pending](playtests/node-platform/spares/cold-waiting-copy.webp) · [Pool after opening](playtests/node-platform/spares/cold-first-copy-applied.webp) · [Jo’s cloud route](playtests/node-platform/spares/remote-jo.webp)

The production desktop shift exercised the planned handoff, connecting the cold spare, and diverting to the cloud spare. Holding and reopening a wired reader also worked on both 60-building layouts and the 100-building single-site floor. The controlled engine runs compared the ready spare under sudden power loss and delaying the build, using the same published posts, traffic and incident time. In a separate desktop check, a held reader finished Rae’s active query, refused Jo’s next query, then delivered Nia’s after reopening. Its applied posts advanced during the hold and its $7/hr lease continued. The shared engine contract repeats that sequence on a small city and restores the hold from a saved layout. A fixed SQL pool reports its actual demand, while installed on-premises capacity remains fixed.

The [screening capacity playtest](#everything-app--keep-the-screening-host-ready) compares booking a second Node.js Pod with activating an installed on-premises host.

### Everything app · Keep the screening host ready

On the 100-building hybrid, remove **Play latest preview** from app-2 and app-14. App-8 then takes playback for gateway-2. Lease 200 transfers/s on the WAN. Keep the same 18 Node.js roofs, stored films, other endpoints and 2,406 offers. To expose the limit, begin with one ready Pod and autoscaling off on app-8. [One ready Pod with two billing reservations](playtests/node-platform/cloud-capacity/reserved-only.webp)

At the 12 s rush, app-8 admits 12 calls and refuses nine in the first second. Request #876 reaches the host in 36 ms. It stops at admission before a Pod runs its program or calls S3. Raising **Ready floor** at 12 s starts a Pod that becomes ready at 16 s. It cannot repair that receipt. Set the floor before replaying to start with two ready Pods. The same preview arrives in 167 ms, including 138 ms of network and 29 ms of Node.js service with zero CPU waiting. At 100 transfers/s, #876 gets past the app’s admission and then fails to reach S3 at 53 ms. [Live boot](playtests/node-platform/cloud-capacity/live-boot.webp) · [First refused request](playtests/node-platform/cloud-capacity/refused.webp) · [Warm replay](playtests/node-platform/cloud-capacity/served.webp) · [WAN limit](playtests/node-platform/cloud-capacity/narrow.webp)

| App-8 setup with 200 transfers/s unless shown | Timely across 2,406 offers | Timely playbacks of 600 | App-8 admission refusals | 30 s lease cost |
| --- | ---: | ---: | ---: | ---: |
| One ready, fixed · one billed reservation | 1,809 | 527 | 78 | $6.1833 |
| Raise the floor to two at 12 s · two billing reservations from the start | 1,846 | 564 | 39 | $6.2500 |
| Autoscale from one · one billed reservation | 1,883 | 600 | 0 | $6.3113 |
| Autoscale from one · two billing reservations | 1,883 | 600 | 0 | $6.2998 |
| Two ready, fixed · two billing reservations | 1,883 | 600 | 0 | $6.2500 |
| Two ready, fixed · two billing reservations · 100 transfers/s | 1,753 | 476 | 0 | $6.2167 |
| One ready, fixed · enable playback on app-10 on premises | 1,852 | 582 | 1 | $6.1833 |

The shared autoscaler now measures quiet time after a Pod finishes booting. With the existing prelude traffic it starts a second Pod at 7 s, which is ready at 11 s and carries #876. A later burst triggers a third Pod. A fixed floor of two serves the same 600 playbacks at a lower bill in this shift. A second reservation reduces some peak rental charges while leaving admissions and service times the same. Billing discounts, boot time, CPU wait and the roof’s socket count are separate. [Autoscaler boot](playtests/node-platform/cloud-capacity/autoscaler-boot.webp) · [Working roof](playtests/node-platform/cloud-capacity/working-roof.webp)

Fitting **Play latest preview** on app-10 sends #876 from gateway-2 to an installed on-premises slot and its wired object-5. The preview arrives in 47 ms and the lease stays level. App-8 still refuses one other request during the shift. On desktop production, replay verified the cloud repair, the fixed-width WAN failure and the local alternative. The ready floor and billing reservation survived reload and Undo. The 60-building hybrid also retained its cloud plan after reload, and both single-site layouts completed their shifts. In the controlled engine run, moving app-8 across the same cloud platform preserved all receipts and lease charges. The smaller search workload in the shared engine tests exercises independent billing, live boot, scale-down and saved in-flight capacity. [Local route](playtests/node-platform/cloud-capacity/local.webp)

The [host outage playtest](#everything-app--spread-playback-across-hosts) follows requests on either side of a power cut.

### Everything app · Spread playback across hosts

Keep the 100-building screening setup and its 200-transfer WAN. At 12.000 s power off app-8. With two ready Pods on that host and no other playback endpoint behind gateway-2, #792 reaches object-4 and the preview starts back before the cut. The reply is lost on the connection to app-8 at 119 ms. The gateway cannot route the next viewer’s #854 and stops it in 3 ms, before any Pod or storage call. The host’s **Follow interrupted request** and the gateway’s **Follow request with no app route** open these receipts separately. [Interrupt the returning preview](playtests/node-platform/host-outage/interrupted.webp) · [Follow the next viewer](playtests/node-platform/host-outage/unrouted.webp)

| Playback fittings under the same cut | Timely across 2,406 offers | Timely gateway-2 playbacks after the cut, of 236 | 30 s lease cost |
| --- | ---: | ---: | ---: |
| Two ready Pods on app-8 alone | 1,646 | 0 | $6.2500 |
| One on app-8 and one ready on app-14 | 1,808 | 162 | $6.1833 |
| One on app-8 and two ready on app-14 | 1,883 | 236 | $6.2500 |
| One on app-8 and install the endpoint on app-10 on premises | 1,770 | 144 | $6.1833 |
| One on app-8 and install the endpoint on four wired on-premises hosts | 1,881 | 236 | $6.1833 |

Fitting playback on app-14 with two ready Pods covers all 236 later viewers at the same lease as the colocated design. #854 goes through app-14’s own Call to object-7 and finishes in 167 ms. In that replay, #792 had already landed on app-14 before the cut. In the four-host on-premises design, #792 still loses its original app-8 reply, while #854 finishes in 62.83 ms through app-16. With only app-10 fitted, #854 finishes in 54 ms, including 7 ms waiting for CPU, and later viewers exceed the host’s admission limit. [Cloud spare](playtests/node-platform/host-outage/cloud-spare.webp) · [One on-premises route](playtests/node-platform/host-outage/local-one.webp) · [Four on-premises hosts](playtests/node-platform/host-outage/local-bank.webp)

A quick cut and restore during #792’s Intake used to let the old Pod finish booked instructions when power returned between events. On the production floor, cutting at the Intake midpoint now stops that request after 3.5 ms of Node.js work, before it calls storage. Fresh Pods boot after power returns. The shared engine check separately confirms that a write already accepted by PostgreSQL can commit during the outage, while its acknowledgement is lost. Production desktop runs reproduced all compared repairs except the one-Pod cloud spare, which was measured in the engine. Independent desktop play reproduced the clustered, cloud-spread and single local outcomes. Power cycle and Undo also kept the fitted roof on the other three lab layouts. Moving app-14 within the cloud platform preserved the controlled run’s receipts and lease cost. [Intake before the quick cut](playtests/node-platform/host-outage/intake.webp) · [The interrupted Intake’s receipt](playtests/node-platform/host-outage/intake-lost.webp)

The [WAN playtest](#everything-app--keep-the-whole-playback-route-local) compares spare compute with a complete route to the data.

### Everything app · Keep the whole playback route local

Keep the two-cloud-host screening setup, with one ready Pod on app-8, two on app-14, and a 200-transfer WAN. Cut the shared link at 12.000 s. Both uplink ports stay powered, and both hosts keep their ready Pods. #792 reaches object-7 before the cut. Its reply is lost during the WAN transfer at 119 ms. The next viewer, #854, stops at gateway-2 after 3 ms because its cloud app route crosses the offline link. The WAN port now shows its own power and the link’s state separately. Follow an interrupted transfer or a new request that could not book the link. [Powered port with an offline link](playtests/node-platform/wan-outage/cut-port.webp) · [Interrupted preview](playtests/node-platform/wan-outage/cut-interrupted.webp) · [Next viewer](playtests/node-platform/wan-outage/cut-viewer.webp)

| Complete routes available during the cut | Timely across 2,406 offers | Timely gateway-2 playbacks after the cut, of 236 |
| --- | ---: | ---: |
| Warm cloud hosts only | 1,536 | 0 |
| Add app-10 on premises with object-5 placed in the cloud | 1,513 | 0 |
| Add app-10 on premises with its original local object-5 | 1,660 | 146 |
| Fit playback on four already wired on-premises hosts | 1,773 | 236 |

All four designs cost $6.25 over the shift. When app-10 can admit #854 locally but object-5 is remote, the request reaches the roof. It fails at the storage Call in 23 ms. Restore object-5 to its local site and the same request finishes in 47 ms. The single host still reaches its admission limit later in the rush. The four-host repair sends #854 through app-16 and object-8. It finishes in 62.83 ms, including 15.83 ms waiting for CPU. The rest of the platform still loses services that depend on the WAN. Moving app-14 within the cloud platform produced identical receipts and cost. [Local roof and remote storage](playtests/node-platform/wan-outage/remote-store.webp) · [Complete local route](playtests/node-platform/wan-outage/cut-local-reply.webp)

With the WAN live at 100 transfers/s, #878 stops at gateway-2 in 3 ms because the transfer limit has been reached. Power off the two cloud apps while their WAN stays healthy and the same viewer stops at the gateway because there is no serving app. The outage, a full link, and absent compute now leave different receipts, even when all three consume the same time. [Live but full WAN](playtests/node-platform/wan-outage/full-viewer.webp) · [Unavailable apps](playtests/node-platform/wan-outage/hosts-off-viewer.webp)

In a separate run, upload #851 reaches object-3 and is stored at 12,339.54 ms. Cutting before that moment stops the upload on its way to the object store. Cutting after the commit loses the acknowledgement while object-3 retains the sixth upload and both render jobs. Both receipts point to the same interrupted WAN. The viewer-facing result and the durable change stay separate. [Cut before storage](playtests/node-platform/wan-outage/write-before.webp) · [Lost acknowledgement](playtests/node-platform/wan-outage/write-after.webp) · [Stored upload and render jobs](playtests/node-platform/wan-outage/write-after-object.webp)

Production desktop replays covered the remote-store and four-host repairs, a full WAN, both app hosts offline, and cuts on either side of the upload commit. The local fittings and WAN switch survived reload. The 60-building hybrid kept its interruption receipt after reconnecting. Both single-site layouts finished their shifts. The single local-host row and the same-site move comparison used controlled engine runs. The compact search check also drops a physically removed bridge during transit and distinguishes that failure from blocked booking. In **Sky prints · Dark archive**, copying the data to a ready B still left 1,024 reads missed. Fitting B on the API and Renderer templates delivered all 2,268 at the same 13.77 credits. [Sky prints template](playtests/node-platform/wan-outage/sky-template.webp) · [Sky prints result](playtests/node-platform/wan-outage/sky-wired.webp)

The [retry playtest](#everything-app--resend-the-same-upload) follows the stored file and render work after reconnecting the WAN.

### Everything app · Resend the same upload

On the 100-building hybrid, upload #851 leaves the creator at 12.250 s and takes the cloud app-5 route to object-3. Cut the WAN just before or just after the storage commit at 12,339.54 ms. Restore the wire around 12.450 s and choose **Resend same upload** from the failed receipt. The resend gets a new attempt number and carries the original upload key and destination. Open the new receipt and follow it to the same store. [Original failed receipt](playtests/node-platform/upload-retry/original.webp)

| What the cut lost | Reuse upload receipts | Response after reconnect | Stored files at object-3 | Jobs waiting there |
| --- | --- | --- | --- | --- |
| Upload before storage | On | File 6 saved | 6 | 2 |
| Receipt after storage | Off | File 7 saved | 7 | 4 |
| Receipt after storage | On | Original receipt for file 6 | 6 | 2 |

The queue separates waiting work from work already assigned to encoders. With receipt reuse off, S3 accepts a repeated upload and adds another Preview and HD job. With it on, S3 finds the durable receipt before checking queue capacity. A lost upload still needs a real write and the two render jobs. [Missing upload recovered](playtests/node-platform/upload-retry/lost-write.webp) · [Two extra jobs](playtests/node-platform/upload-retry/duplicate.webp) · [Original receipt recovered](playtests/node-platform/upload-retry/reused.webp)

With app-5 offline, connect app-7 to object-3. The resend can now run through the replacement roof while the original store supplies file 6. Without the cable, the retry stops at the gateway and names object-3. Another reachable S3 building has its own data. The controlled reconnect at 12.450 s gave the cloud resend a 167 ms trip and 367 ms from the creator’s first send. Resending via app-7 took 57.5 ms, including 10.5 ms waiting for Pod CPU. Both recoveries exceeded the original 200 ms promise. [Replacement roof and original store](playtests/node-platform/upload-retry/alternate.webp)

The manual resend uses the real gateway, modules, cables and queue. It keeps the original timed outcome in the shift and reports the eventual result against the first send. Scheduled offers keep the same routing order and replay identity when a manual retry is inserted. In the controlled lost-receipt comparison, all 2,406 scheduled offers kept their routes and timings with receipt reuse on. The shared engine check reopens a saved in-flight retry, reuses the store through another application host, and exercises a search after the retry. Production desktop verified all four retry paths, kept the store setting on reload, and showed the waiting work separately from jobs that had started encoding. [Follow the encoder assignment](playtests/node-platform/upload-retry/encoding.webp)

The [encoder queue playtest](#everything-app--who-gets-the-next-encoder) compares repeated uploads and new work under the same launch traffic.

### Everything app · Who gets the next encoder?

Keep the 100-building hybrid screening layout. Upload #851 reaches object-3 through app-5 and stores file 6. At about 12.45 s, open that receipt and send six retries or six new uploads. Both bursts use the real public entrance, app handler and storage Call. The six requests are spaced by 50 ms. The store already has four pending render jobs before the encoder pickup, including the regular screening work.

| Burst and setting at object-3 | Jobs waiting before 13 s | #851 Preview | #851 HD | #852 Preview with six new uploads |
| --- | ---: | ---: | ---: | ---: |
| Six retries · reuse receipts · Previews first | 4 | 1.756 s | 4.756 s | — |
| Six retries · store every attempt · Previews first | 16 | 1.756 s | 6.762 s | — |
| Six new uploads · Previews first | 16 | 1.756 s | 6.762 s | 3.262 s |
| Six new uploads · Arrival order | 16 | 1.756 s | 4.756 s | 11.268 s |
| Six new uploads · HD first | 16 | 13.765 s | 4.756 s | Still waiting at shift close |
| Six new uploads · HD first · fourth wired worker | 16 | 9.762 s | 4.756 s | 11.268 s |

Times run from each creator’s send to the result arriving back at S3. Upload #852 is a regular offer sent at 12.750 s. Its Preview competes with the burst. Preview priority gives that creator something to watch sooner, while file 6’s HD version waits about two seconds longer than under Arrival order. The fourth physical encoder raises the 30 s lease from $6.2891 to $6.3558 in the matched burst and reduces the Preview delay under HD-first. Receipt reuse leaves the network requests in the burst and removes the repeated render work. The physical queue order at object-3 changes only the jobs sent from that store. [Reused burst](playtests/node-platform/encoder-queue/reused.webp) · [Repeated render work](playtests/node-platform/encoder-queue/retries.webp) · [More physical capacity](playtests/node-platform/encoder-queue/extra.webp)

On the receipt, select the named worker beside Preview or HD to inspect the exact assignment and remaining encoding time. Input crossing, encoding and result return now take place on the shared clock. For file 6’s local Preview, the worker takes the job at 13.000 s, receives the input at 13.003 s, and the output reaches object-3 at 14.006 s. The result stays unavailable if that last transfer is lost. A power cut during encoding returns the durable film to the queue and a brief restore cannot revive the old assignment. In the unrelated object-9 check, HD-first leaves request #335 without a preview at 5.367 s. The earlier scheduler counted a future result as playable at the start of the second. [Inspect a live worker](playtests/node-platform/encoder-queue/worker.webp) · [Preview still unavailable](playtests/node-platform/encoder-queue/early.webp)

Desktop production covered the repeated and reused bursts, both priority extremes, and the extra encoder on a prepared 101-building floor with both physical cables. The table uses controlled offer times, including Arrival order. Moving worker-3 elsewhere on the same platform preserved the render timestamps. The shared tests also restore an in-flight encode at a checkpoint and cut an encoder or a result wire before delivery.

### Everything app · Who gets a dedicated encoder?

On the same 100-building hybrid floor, keep the three workers and their cables at object-3. Select #852, a regular screening upload sent at 12.750 s, and send six new uploads at 13, 17 and 21 s. Change **Assignment** on worker-3 between **Shared** and **Preview only**. Measure the 20 files sent from 12.750 to 21.250 s. Use 2.5 s for Preview and 8 s for HD as comparison cutoffs from each original send to arrival back at storage. The API has its own 200 ms upload promise. It acknowledges #852 in 75 ms in all four builds.

| Queue order at object-3 | Worker-3 assignment | Preview ready by close | Preview within 2.5 s | HD ready by close | HD within 8 s |
| --- | --- | ---: | ---: | ---: | ---: |
| Previews first | Shared | 20 | 3 | 5 | 1 |
| Previews first | Preview only | 20 | 6 | 4 | 0 |
| HD first | Shared | 0 | 0 | 10 | 4 |
| HD first | Preview only | 15 | 1 | 7 | 2 |

Under HD-first, #852’s Preview waits through shift close with three shared workers. A dedicated worker returns it in 2.259 s and #852’s HD still arrives in 4.256 s. With Previews first, the first upload in the second burst, #1410, waits 5.012 s in the shared pool and 2.006 s with the reserved encoder. At 25.125 s in that reserved run, the dedicated worker is idle with zero Previews and 16 HD jobs waiting at storage. All four builds cost $6.25 for the 30 s lease and fulfill 1,881 of 2,406 scheduled API visits on time. [Shared under HD-first](playtests/node-platform/render-reserve/shared.webp) · [Dedicated Preview receipt](playtests/node-platform/render-reserve/reserved.webp) · [Waiting HD jobs](playtests/node-platform/render-reserve/queue.webp) · [Idle dedicated worker](playtests/node-platform/render-reserve/idle.webp)

An assignment filters the worker's next pickup. If both types of worker become free at the same instant, the dedicated worker gets first chance at compatible work. The other workers keep taking from the store's queue order. An encode already admitted finishes on its existing assignment. A worker needs a live path both ways for a new pickup. With worker-3's return cut, supplying only the input lead to a Preview-only worker-4 leaves #852 waiting. With both leads in place before 13 s, worker-4 returns the same Preview in 2.259 s. Moving a worker on its existing site or reserving worker-21 in place of worker-3 preserves the measured deadlines. With the scheduled load alone, both policies deliver both comparison files on time.

Desktop verified the four strategies, the idle slot, assignment persistence after reload and Undo. In a live desktop repair, #852 stayed pinned while adding both cables to worker-4. Adding the return at 14 s brought the Preview back in 3.259 s. The cable tool uses the same equipment compatibility as the lab's model. An unrelated archive exercise supplies two stores over real routes to one shared worker. The worker rotates across those stores and resumes the same pickup order after a checkpoint. A pinned manual offer stays attached to its own upload on replay. [Input lead only](playtests/node-platform/render-reserve/one-way.webp) · [Return lead added](playtests/node-platform/render-reserve/repair.webp)

### Everything app · Can the Preview worker lend a slot?

On the 100-building hybrid, set object-3 to **HD first** at 13 s. Keep the same three encoders and both cables to each. Choose **Shared**, **Preview only**, or **Preview then HD** on worker-3. Use #852 to send six new uploads once at 17 s. At 26 s, open the **Upload film** handler on app-5 and follow **Last call #2117**. The six manual visits and the four scheduled films sent from 12.750 s on give ten comparison files. All three builds cost $6.25 and meet 1,881 of 2,406 scheduled API promises. [Follow #2117 from the upload roof](playtests/node-platform/render-lend/roof.webp)

| Worker-3 assignment | Preview ready by close | Preview within 2.5 s | HD ready by close | HD within 8 s | #2117 Preview at close |
| --- | ---: | ---: | ---: | ---: | --- |
| Shared | 2 | 1 | 7 | 4 | Waiting for a worker |
| Preview only | 10 | 4 | 5 | 3 | Ready in 1.256 s |
| Preview then HD | 8 | 2 | 6 | 3 | Encoding |

The timing cutoffs are measured from the offer to the result arriving back at object storage. #2117 has the same 167 ms upload receipt in all three runs. On **Preview then HD**, worker-3 finishes its assigned Preview at 25.021 s and borrows file 12’s HD work. The film crosses its cable in 3 ms and uses the encoder for four seconds. #2117’s upload reaches the same store at 25.836 s, while the loan is still running. At 26 s the receipt shows **Waiting for a worker**. Worker-3 shows **Borrowed slot** and 3.024 s of service remaining. File 12 reaches storage at 29.027 s. Worker-3 starts #2117 after releasing the slot, and its Preview still needs encoding at close. [Borrowed slot and waiting Preview](playtests/node-platform/render-lend/borrowed.webp) · [Preview still encoding at close](playtests/node-platform/render-lend/late.webp)

Ordinary pickups get first access before a worker can borrow. The loan uses the same queue, round-trip cable eligibility and service events as a regular pickup. Changing the next assignment during that encode leaves its booked work in progress. Under the more sustained 13, 17 and 21 s bursts, with **Previews first**, lending behaves like Shared at the two measured cutoffs. The second burst's first creator, #1410, needs 5.012 s for Preview with lending and 2.006 s under strict reservation. Lending gets #962’s HD back in 7.968 s. Strict reservation takes 14.980 s for that file.

A separate small upload workload restores a borrowed slot in flight and changes its assignment back to Preview only. The running HD result still arrives, the waiting Preview gets the next slot and the remaining HD stays queued. In a desktop incident, briefly cutting worker-3’s power at 26 s put file 12’s durable HD job back in the queue. #2117’s Preview returned in 1.256 s after power was restored, and file 12 lost its HD completion before close. Desktop also checked all three policies and persisted assignment after reload and Undo. [Strict reservation](playtests/node-platform/render-lend/strict.webp) · [Power loss during the loan](playtests/node-platform/render-lend/power-cut.webp)

### Everything app · Can the creator pick up their own film?

Keep the 100-building hybrid screening layout. At 13 s choose **HD first** at object-3 and set worker-3’s assignment for the comparison. Send six new uploads from #852 at **16 s**. Open app-5’s **Upload film** endpoint at 20 s and keep #1631’s receipt for file 14. At 23 s select **Get HD**. At 26 s return to the same endpoint and open its latest upload, file 15. At 27 s select **Get Preview**. The extra public calls make this receipt display as #2122 for the same scheduled offer shown as #2117 in the earlier pass.

| Worker-3 assignment | File 15 Preview pickup due in 2.5 s | File 14 HD pickup due in 10 s |
| --- | --- | --- |
| Shared | Still rendering after the deadline | Received in 9.424 s |
| Preview only | Received in 1.436 s | Still rendering after the deadline |
| Preview then HD | Received late in 3.436 s | Received in 9.424 s |

The file 15 upload acknowledgement is 167 ms in all three runs. The lease costs $6.25 and the scheduled API score is 1,882 of 2,406 timely. Pickup outcomes are measured per film and rendition. Each creator checks through the public fiber entrance, gateway and the installed playback program. The request carries the file address from the acknowledged receipt. A store reads that address at the instant its Call arrives and replies through the same Pod. The creator checks at 500 ms intervals when replies allow, up to 16 trips, and only a ready film that actually reaches the creator settles the pickup. A quick **Rendering** response meets the request’s own 200 ms promise while leaving the rendition outstanding. [Successful Preview through the Node.js roof](playtests/node-platform/film-delivery/preview-roof.webp) · [A truthful Rendering response](playtests/node-platform/film-delivery/rendering.webp) · [A late Preview pickup](playtests/node-platform/film-delivery/late-preview.webp) · [An on-time HD pickup](playtests/node-platform/film-delivery/hd-pickup.webp)

In the strict-reservation desktop run, the 27 s check leaves while file 15 is encoding and reaches object-3 after it becomes ready at 27.006 s. The payload arrives back at 27.186 s. Cutting app-5’s storage cable at 27 s changes the check to **app-5 cannot reach object-3 for this film** even though its Preview becomes ready. Restoring the cable at 28 s lets the next check return the file at 28.186 s, or 2.436 s from the upload, inside the creator’s limit. In the controlled runs, connecting app-5 to object-9 during the cut still cannot resolve the address. Blocking the real reply path also leaves the pickup unsatisfied. Moving worker-3 on the same site preserves both pickup times, and tightening the creator’s promise changes the outcome without changing the request and delivery times. [Storage route cut](playtests/node-platform/film-delivery/cut.webp) · [Next check after repair](playtests/node-platform/film-delivery/repaired.webp)

The separate small-workload check restores an active creator pickup from a checkpoint. With a warm generic playback cache, the exact file still reaches its own store. The first check returns **Rendering** and the next returns the requested file once it is ready. A lost upload acknowledgement offers no creator receipt, and a lost pickup reply delivers no film. Desktop Replay and reload retain the worker assignment and start the shift with fresh pickups. The same mechanic on the 60-building single-site floor returns file 6’s Preview over the local roof and store in 47 ms. [Single-site pickup](playtests/node-platform/film-delivery/single-site.webp)

### Everything app · Give the screening crew somewhere to go

Start on the 100-building hybrid. Set the WAN lease to 200 transfers/s. Turn autoscaling off on app-8 and app-14, fit playback on app-14, and give it two ready Pods and two billing reservations. At 13 s fit playback on app-6. Open its **Upload film** receipt #852 and expand **Screening rush**. All comparisons below start the same 12 uploads, 110 ms apart. The creators use gateway-2 for object-3 and have separate places in its app rotation. With pickups enabled, each acknowledged creator starts checking at 14.9 s and has five seconds from their own upload to receive the exact Preview.

| Build or workload at 13 s | Upload receipts | Previews received by promise | Pickup calls sent / failed | Scheduled API visits on time | Object-3 HD ready at close |
| --- | ---: | ---: | ---: | ---: | ---: |
| App-6, uploads only | 8/12 | — | 0 / 0 | 1,877 | 12 |
| App-6, uploads and pickups | 8/12 | 8/12 | 40 / 18 | 1,866 | 12 |
| Connect app-2 and app-14 to object-3 | 12/12 | 9/12 | 78 / 19 | 1,872 | 12 |
| Also share workers 4, 13 and 22 with object-3 | 12/12 | 12/12 | 60 / 14 | 1,875 | 20 |
| App-2 and app-14, original encoders set to Preview only | 12/12 | 12/12 | 60 / 14 | 1,875 | 5 |
| Local alternative, fit and wire app-10 and app-12 and share the three workers | 12/12 | 12/12 | 60 / 8 | 1,867 | 20 |

Every row uses the installed 100 buildings, the same $6.25 lease and 2,406 scheduled API offers. The cohort has its own measured receipts and pickup outcomes. In the one-app runs, all 77 scheduled uploads meet their request deadline. Turning on pickups reduces timely scheduled playback from 598 to 594 and correct timely headline reads from 453 to 449. Scheduled headline offer 1238 takes 47 ms with uploads only and hits a Pod admission refusal once pickups start. Shared encoders take real pickups from either connected store. Each has a lead to accept work and one to return it. Reserving the three original encoders also meets the Preview promise and leaves fewer HD films complete. The local app alternative brings all 12 creators home and leaves more publishing work late or failed, with 567 timely Publishing visits versus 575 on the shared hybrid repair. [Single-app refusal](playtests/node-platform/creator-screening/refused.webp) · [All 12 on the shared hybrid build](playtests/node-platform/creator-screening/crew.webp)

Follow creator #970, offered at 13.990 s. The first build refuses its upload at app-6 after 6 ms. Wiring the two app routes brings back a 167 ms receipt for file 17. The Preview waits for an encoder and returns to its creator in 5.577 s. Sharing the three workers moves it to 4.577 s via the same app-14 playback route. Both final trips take 167 ms. The queue change saves the creator two checks and a full second. In the local build the creator gets the Preview in 4.457 s, with a 47 ms trip through app-12. [Late file 17](playtests/node-platform/creator-screening/late.webp) · [File 17 with shared encoders](playtests/node-platform/creator-screening/recovered.webp) · [Local playback roof](playtests/node-platform/creator-screening/local.webp)

The installed-build comparison shares encoders at 13 s. Wiring all six leads at 16 s instead keeps all 12 receipts and brings 11 creators in on time with 72 checks. Work already booked on a busy encoder keeps its original slot. In a separate live repair to the one-app build, wire app-12 and fit its playback endpoint at 16 s. Return to the crew from the footer and resend #970. App-6 now admits the retry, which takes 47 ms. The receipt arrives late against the original 200 ms upload promise. Its Preview pickup still meets the five-second promise at 4.104 s from the original send. The crew shows nine receipts across the same 12 people. [Retry after the floor edit](playtests/node-platform/creator-screening/retry.webp)

The synthetic Library desk exercise starts the crew against two wired roofs, restores an in-flight shift, compares uploads-only demand and recovers one refused creator. Moving worker-3 on the same site preserves the measured routes and times. Tightening the Preview promise to 4.5 s changes the shared repair to 11 timely pickups with all 60 calls and delivery times intact.

### Everything app · Send a ready notice

Keep the same 12 creators and the 100-building hybrid screening build. Fit playback on app-6 and wire app-2 and app-14 to object-3. Start with the three original encoders and send the crew at 13 s from #852. For **Send crew for notices**, give object-3 a separate outgoing cable to each app that can acknowledge the upload on gateway-2’s serving bank, app-2, app-6 and app-14 in this build. These are callbacks to the apps where the creators have live connections. The normal application-to-storage cables still carry the actual file reads. [Ready notice on the creator receipt](playtests/node-platform/film-notice/notice.webp) · [Separate pickup on the roof](playtests/node-platform/film-notice/pickup.webp)

| Mode and incident | Notices received | Public film reads | Pickups within 5 s | Pickups by close | Scheduled API visits on time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Polling | — | 78 | 9/12 | 12/12 | 1,872 |
| Notices with all callback cables | 12 | 12 | 10/12 | 12/12 | 1,877 |
| Notices with only normal storage Calls | 0 | 0 | 0/12 | 0/12 | 1,877 |
| Notices, callback to app-6 cut at 18 s | 10 | 10 | 8/12 | 10/12 | 1,877 |
| Notices with fallback, same callback cut | 10 | 15 | 11/12 | 12/12 | 1,877 |
| Notices with three more shared encoders | 12 | 12 | 12/12 | 12/12 | 1,877 |

All 12 uploads receive their receipts in each build, with the same $6.25 lease and 2,406 scheduled offers. A notice is emitted by the store after the worker’s result arrives back over its return cable. It uses the callback lead to the issuing app, then the app’s existing connection through gateway and fiber. The recipient receives the store, file and rendition address. The notice prompts a separate public read through the fitted Node.js playback handler, and only that read can complete the pickup. On the healthy notice build all 677 scheduled video visits meet their request promise, compared with 673 when the crew polls.

Follow #972, file 19. Its Preview reaches object-3 at 19.021 s. Polling sees the film at 19.447 s, 5.237 s from upload. The healthy notice reaches the creator at 19.030 s and its read returns the film at 19.077 s, 4.867 s from upload. Cutting the callback to app-6 at 18 s loses two notices. The already completed file remains in the store. With fallback, any creator still waiting at 18.5 s can start making ordinary reads. #972’s 19.000 s check reaches storage after the film is ready and returns it in 4.848 s from upload. Four timers fire in that run. Their ordinary checks still use the same app and storage capacity. #970’s file, in contrast, becomes ready after its own deadline, so serving that creator on time requires improving the render queue. [Lost callback](playtests/node-platform/film-notice/cut.webp) · [Fallback read recovers the exact file](playtests/node-platform/film-notice/fallback.webp)

The direct callback is a live delivery. A missing lead, an interrupted transfer or a closed app connection can lose it. Reconnecting an interrupted cable does not replay old events. Desktop exercised installed callbacks, lookup-only wiring, a live callback cut and fallback with that cut. Sharing three existing encoders also met all 12 deadlines and finished 20 HD versions at object-3. [Notice route with enough encoder capacity](playtests/node-platform/film-notice/capacity.webp)

The smaller independent workload saves an in-flight notice, reopens it at the same clock cursor, cuts its outgoing lead, and checks that a recovered public read is still required. In a separate branch the notice successfully lands and the file read loses its path. In the 100-building control case, moving app-6 to another tile on the same site preserves the routes and their timings. #972’s local notice takes 9 ms. #970’s notice crosses the WAN to app-14 and back through gateway-2 in 69 ms. Changing the creator cutoff to 4.7 s changes the timely count from ten to nine with the same 12 notices and 12 reads.

### Everything app · Catch up from Kafka

Keep the same wave of twelve creators and the 100-building hybrid. Share workers 4, 13 and 22 with object-3. Use the same app-2, app-6 and app-14 playback routes, with two ready Pods at app-14. Fit **object-3 → Kafka** and **Kafka → app-2, app-6 and app-14**. At 13 s, select **Use Kafka notices** under the screening rush on #852's receipt. For the outage comparisons, apply the fault at 18 s and restore it at 19 s. Compare with direct notices and the same one-second cut to their object-3 → app-6 callback.

| Design and fault | On-time pickups | Previews received | Public film reads | #972 pickup from upload |
| --- | ---: | ---: | ---: | --- |
| Direct callback cut | 11/12 | 11 | 11 | Missed |
| Direct callback cut with timed fallback | 12/12 | 12 | 12 | 4.337 s |
| Kafka route, no fault | 12/12 | 12 | 12 | 3.872 s |
| Kafka → app-6 cut | 12/12 | 12 | 12 | 4.852 s |
| Object-3 → Kafka cut | 11/12 | 12 | 12 | 4.860 s |
| App-6 power cycled | 11/12 | 12 | 12 | 8.846 s |

With the subscriber cable cut, the log holds all twelve ready events. App-6 remains at committed offset 9. Restoring the cable forwards offset 12 to #972 at 19.009 s and the separate film read returns at 19.062 s. With the producer cable cut, Kafka has nine records and storage holds three ready events in its outbox, including the exact one for #972. Fixing the lead writes the missing records. #972 still meets the promise. The cloud creator #970 gets a copy at 19.239 s, after their deadline at 18.990 s. With a power cycle, app-6 needs a replacement Pod. Kafka holds the event until the new Pod is ready at 23 s, and #972's read returns at 23.056 s. A live connection at the gateway lets the replacement route this notice. Power loss at the gateway itself closes that connection. [Subscriber cursor held](playtests/node-platform/kafka-ready/held.webp) · [Producer outbox](playtests/node-platform/kafka-ready/outbox.webp) · [Caught up after repair](playtests/node-platform/kafka-ready/pickup.webp) · [Pickup on the replacement Pod](playtests/node-platform/kafka-ready/restart.webp)

The ready topic is separate from Kafka's other events. It retains up to 20 seconds of notices, subject to the same record limit as the ordinary log. Storage keeps an event in its outbox until Kafka's receipt returns. Each Kafka subscriber commits its offset after the notice reaches the creator and the app's acknowledgement crosses back to Kafka. A notice and an offset commit both leave the film in storage. The creator's exact public read delivers it. With #972's subscriber acknowledgement cut in flight at 18.028 s, the broker replays the event after 19 s. The creator still gets one file read with the original 18.082 s delivery and the log eventually commits offset 12. The independent small-workload check also loses a producer acknowledgement and accepts a retry at the original log offset.

All builds pay the same $6.25. The two wire cuts keep 1,877 of 2,406 scheduled visits timely. The app power cycle drops that to 1,872. Moving app-6 within its site preserves the subscriber repair's timings. Tightening the Preview promise to 4.8 seconds makes #972 late with the same physical work. Desktop shows the held cursor, the producer outbox, the replacement Pod and the exact film read. Reload and Replay preserve the installed leads and start a fresh shift.

### Everything app · Two crews share the WAN

In the 100-building hybrid, keep the same publisher, subscribers and shared encoders. Start a crew from #852 at 13 s, cut **Kafka → app-14** at 15 s and start a second crew from the same receipt at 16 s. At 18 s, Kafka holds nine events and app-14 has three awaiting commit. Restore that lead and compare how the same creators get their films. The other app subscribers keep advancing while app-14 is cut. [Held subscriber and wired floor](playtests/node-platform/kafka-overlap/held.webp)

| Design after 18 s | Crew 1 on time | Crew 2 on time | Crew 2 received | Timely scheduled visits | Lease |
| --- | ---: | ---: | ---: | ---: | ---: |
| Restore, 100 transfers/s | 10/12 | 11/12 | 11/12 | 1,857 | $6.237 |
| Restore, 200 transfers/s | 10/12 | 12/12 | 12/12 | 1,875 | $6.250 |
| Restore, 100 transfers/s, add playback to the wired local app-4 | 11/12 | 12/12 | 12/12 | 1,865 | $6.237 |

All 24 uploads are acknowledged and all 24 notices reach their creators in each comparison. Creator #1308's Preview finishes on object-3 at 18.018 s, and the notice at offset 13 reaches the creator via app-14 at 18.477 s in all three runs. In the first run the follow-up read hits the WAN limit after 36 ms of network time and 17 ms on the Pod. It never reaches S3. The wider WAN gets file 20 back at 18.644 s. Installing the same playback handler on app-4 and wiring its Call to object-3 keeps the notice on app-14 and returns file 20 through app-4 at 18.533 s. Both crews bring back all their films with either change. Leaving the subscriber connected throughout gives 12 on-time pickups per crew on the 100-transfer WAN. [Refused film read](playtests/node-platform/kafka-overlap/refused.webp) · [Notice and recovered pickup](playtests/node-platform/kafka-overlap/creator.webp) · [Live pallet on app-4](playtests/node-platform/kafka-overlap/in-flight.webp) · [Local playback roof](playtests/node-platform/kafka-overlap/local-roof.webp)

There is a cross-service tradeoff. Sol's simultaneous feed read #1632 comes back from the posts primary in 147 ms with local playback. With the wider WAN, the load balancer can send it to app-18's inbox instead. That 47 ms reply holds an older page. Moving app-14 by 352 world units within the same site leaves the local playback comparison's transfers, timings and scores unchanged. Tightening only the pickup promise from 5 s to 2.5 s leaves all 24 routes and arrivals intact and changes the on-time counts from 11 and 12 to two and zero.

For a retention comparison, use #78 and start at 2 and 4 s, cut the same subscriber at 3 s and reconnect at 28 s. The first crew loses four notices. The second crew's twelve notices and films all get through. The first missing creator, #136, has a ready film on object-3 and an expired offset on Kafka. **Check Preview again** reads that exact film through the public application. It comes back 27.167 s after the upload, beyond the original 5 s promise. Restoring at 24 s instead delivers the original notice and a late read. Restoring at 25 s misses that notice. Before dispatching work exactly on a second boundary, the shared clock opens the new transfer window. The small independent storage-and-worker run checks that repair waits for that window, and that an expired event can be followed by one real read with the original deadline. Desktop Replay and reload preserve the installed routes and open a fresh shift. [Earlier crew after expiry](playtests/node-platform/kafka-overlap/expired.webp) · [Exact read after expiry](playtests/node-platform/kafka-overlap/recovered.webp)

The same desktop build lets app-4 drag from 4×4 to 4×5 in the 60-building layouts and the 100-building single-site layout. Its handler stays installed through reload, and Undo restores the larger footprint after shrinking back. The museum roof still shrinks from 4×4 to 3×3 and keeps the smaller footprint on reload. [Drag on the 60-building hybrid](playtests/node-platform/kafka-overlap/resize.webp) · [Museum drag](playtests/node-platform/campaign/dragging.webp)

**Next experiment** — compare Kafka's sequential catch-up on one restored subscriber with independent subscribers that have their own public paths. Keep the same creators and deadline. Check whether one slow or unreachable creator can delay later ready events and where the player can see that delay.

### Everything app · Build the launch briefing

Open [Roof study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=1) on the 100-building hybrid. The floor still runs its 2,406 scheduled requests and now adds 160 readers who ask for a briefing within 320 ms. Each wants the current headline from the publishing dataset and the latest three available posts from a separate dataset. A Call retrieves one of those records. Pack combines the two results into the reply. Its receipt shows the two returned values against the independent promises recorded when the request opened.

| Host | Fitted roof | Application job |
| --- | --- | --- |
| app-7 | 3×3 | Upload and playback use one Call for each endpoint. |
| app | 4×4 | Posts primary, then headline replica, then Pack and Reply. |
| app-2 | 4×4 | Starts with only the posts Call. Fit the second Call, Pack and a return path. |
| app-4 | 4×6 | Retrieves posts, tries the headline replica and checks the edition. A refused or older headline can take a separate belt to the headline primary before Pack. |

On the hybrid, the one-Call program on app-2 processes #342 in 144.75 ms and has no briefing to send. Adding a headline Call and Pack delivers both records on replay in 183.75 ms. On app-4 the larger program uses 13 fitted machines and three separate three-socket Calls. In the healthy shift it gives the same 29 current on-time and 11 stale replies as the six-machine circuit on identical hardware. For #1740 the smaller program takes 180 ms and the larger takes 200 ms. Both return headline v4 and posts 19, 18 and 17. The additional belt and Filter time earns its place when a dependency refuses or returns a version the reader has already superseded. [3×3 media roof](playtests/node-platform/briefing/media.webp) · [4×4 briefing](playtests/node-platform/briefing/direct.webp) · [4×6 briefing in flight](playtests/node-platform/briefing/extended.webp) · [One-Call failure](playtests/node-platform/briefing/incomplete.webp) · [Same receipt after repair](playtests/node-platform/briefing/repaired.webp)

Cut just **app-4 → reader** from 16 to 19 s. Keep both writers up. With the smaller circuit, the same #1740 fails at the headline Call after 148 ms. With the larger circuit, the refusal exits Miss, visits the headline primary and reaches the reader in 307 ms, including 200 ms in the two SQL queries and 83 ms on the roof. Across the ten affected calls, the larger circuit sends all ten briefings back, three on time. A wired warm spare gives the smaller circuit a third option. It keeps #1740 at 180 ms and recovers the full healthy result for app-4. All three comparisons lease the same $6.15 of equipment. [Compact failure](playtests/node-platform/briefing/no-replica.webp) · [Large roof fallback](playtests/node-platform/briefing/primary.webp) · [Compact roof with a wired spare](playtests/node-platform/briefing/warm-spare.webp)

A 4×5 refit fits the fallback Call on the left wall and merges both headline paths at the same Pack. It saves four sockets and keeps the Filter. For #1736 during the outage the left-wall route takes 329 ms, compared with 325 ms on the 4×6. The refitted program survives reload. Trying to shrink it again selects the Call that needs the last row. [Tighter 4×5 fallback](playtests/node-platform/briefing/tight-fallback.webp)

A second experiment leaves the replica reachable and cuts its replication cable at 3 s. App's compact briefing reads the headline primary, giving returning readers evidence of a newer edition. The extended roof sees v1 on #576, compares it with the v2 the reader saw and takes the No belt. The writer supplies v2 in 328 ms, after the 320 ms promise. A first visitor has no prior edition to compare, so a healthy connection and a passed Filter can still yield stale content. [Filter follows the known edition](playtests/node-platform/briefing/older-copy.webp)

Desktop production covered arranging the modules on app-2, comparing a pinned receipt, repairs, Replay, reload, the 60-building hybrid and the 100-building single site. Moving app-4 within its site from (1,472, 416) to (1,888, 128) preserves every measured request on the study. Tightening only the deadline to 200 ms changes 79 timely briefings to 43 with the same calls and return contents. An independent small installation checkpoints the first of two distinct reads and checks that a roof without Pack cannot deliver a briefing.

### Everything app · The two halves of the briefing

Open [Parallel study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=parallel) on the 100-building hybrid. The same 160 briefing requests now have a 240 ms promise. At app-4, a fitted Filter in **Split both** mode puts a copy of the request in each lane. A middle Filter routes the neutral ticket to the headline Call and the returned page toward Pack. Both lanes share that belt and take turns on the same Pod. Each Call uses its own wire, booking, service and return. Pack waits at one physical socket for both branches and sends one briefing. [Working roof](playtests/node-platform/parallel-briefing/live.webp) · [First result waiting at Pack](playtests/node-platform/parallel-briefing/waiting.webp)

| App-4 program under the same demand | Lin #136 | App-4 timely / 40 | Briefings timely / 160 | Timely across all services |
| --- | --- | ---: | ---: | ---: |
| Serial Calls to both primaries | 280 ms · late | 0 | 44 | 1,837 |
| Split, both primaries, wait in Pack | 197 ms · on time | 33 | 77 | 1,867 |
| Compact serial program with wired warm headline replicas | 180 ms · on time | 29 | 73 | 1,876 |

All three cost $6.15. Lin asks for headline v1 and post 1. In the split build, the posts query runs from 1,159 to 1,259 ms and the headline query from 1,185 to 1,285 ms. They overlap for 74 ms. The page reaches Pack at 1,283 ms. Pack waits 18 ms for the headline, spends 8 ms packing and releases one reply. The two queries consume 200 ms of combined service even though the round trip is 197 ms. With the compact replica circuit, eleven of app-4's later briefings are stale, and the headline primary has more of its pool available to publishing. [Serial receipt](playtests/node-platform/parallel-briefing/serial.webp) · [Same receipt in parallel](playtests/node-platform/parallel-briefing/joined.webp) · [Compact warm route](playtests/node-platform/parallel-briefing/spare.webp)

Switch **Split both** off and Lin's only surviving Call reaches Pack with a headline. The roof stops with one missing-result failure. Pin that ticket and Undo to restore the fitted split. Lin's replay returns both records. Cutting app-4's headline-primary lead leaves the other lane's query running. It reaches Pack, and the caller gets one failure identifying Lane 2. Repairing the lead returns complete briefings. The shared test also cuts a reply after the SQL query was booked and resumes from a checkpoint with one branch already waiting. Neither outcome creates a second caller receipt. [Incomplete join](playtests/node-platform/parallel-briefing/incomplete.webp) · [Same ticket after Undo](playtests/node-platform/parallel-briefing/undo.webp) · [Cut to the headline primary](playtests/node-platform/parallel-briefing/cut.webp)

Moving app-4 from (1,472, 416) to (1,888, 128) preserves the timed transfers and answers. Changing only the deadline from 240 to 320 ms keeps those same routes and returns and raises on-time briefings on app-4 from 33 to 40. Desktop replayed both the 60- and 100-building layouts in single-site and hybrid, and reload preserved the fitted split after Undo. The same Split and Pack can compare the two actual editions of one headline on an ordinary article endpoint. That recipe waits for both and keeps the newer copy. A hold on its reader shows which lane refused.

### Everything app · Follow the engine reference

Open [Key study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=keys). The hybrid has 102 full-size buildings, including one PostgreSQL building for Plans and one for Engines. It adds 112 schematic reads to the existing shift. A full plan has 315 ms. A cone-only request has 200 ms. Each schematic host has its own editable roof and cables. App starts with two installed slots so a routing improvement can be measured under the ordinary traffic it still serves.

| Fitting on the same hybrid floor | Schematic reads on time / 112 | On time across all services |
| --- | ---: | ---: |
| Starter | 58 | 1,887 |
| Bind app-2’s second Call to the returned `engine_id` | 66 | 1,896 |
| Change only app’s belt to a Filter that skips unrequested fields | 80 | 1,909 |
| Fit the conditional read and correct key on all three serving roofs | 98 | 1,927 |

All four cost $6.42 for the shift. Rae’s Moth #734 reaches the same two databases in 299 ms before and after the edit. The starter sends the plan’s ticket ID, 17, to Engines and successfully returns engine #17 with a green pipe. After binding the second Call to the row’s `engine_id`, it returns engine #7 with the correct purple pipe. Both trips spend 200 ms in SQL, 24 ms on the wire and 19 ms waiting for the Pod. Bea’s cone #499 returns only the requested cone in both versions. The Filter removes the unnecessary Engines trip and brings the reply from 297 to 163 ms, cutting SQL service from 200 to 100 ms. The added Filter still spends CPU on full requests. [Wrong engine](playtests/node-platform/key-study/wrong-engine.webp) · [Same ticket after rebinding](playtests/node-platform/key-study/engine-repaired.webp) · [Cone-only reply](playtests/node-platform/key-study/cone-only.webp)

Cut app-4’s Engines cable between 1 and 12 s. Five full requests on that host fail and the cone-only lane continues to work. On desktop, Ari’s #136 fails in 165 ms and returns the full Kite schematic in 304 ms after restoring the cable and replaying. A stored optional engine reference must resolve. When no optional engine is present, Pack preserves the empty slot and the second Call can take its local Miss without dialing a server. Moving app-4 to a distant position on the same site leaves all 112 trips and results unchanged. Relaxing the promises changes the verdicts to 104 timely with the same replies, work and trip times. The shared engine test repeats the dependent query for articles and authors, uses author ID zero, restores the admitted circuit mid-call, and checks a severed return. The study seeds both tables read-only and uses the lab's flat SQL service time per query. The receipt also records examined rows. [Cut engine cable](playtests/node-platform/key-study/cable-cut.webp) · [Same ticket after restoring the cable](playtests/node-platform/key-study/cable-restored.webp)

Desktop play at 1520 × 940 and 1.25 device pixel ratio covered changing the Call key, fitting the Filter, following the same pinned tickets through Replay, reloading the key, and running the 60- and 100-building layouts in single-site and hybrid configurations. The independent review compared two dedicated schematic hosts at the same $6.55 lease. With one host available behind each gateway, 93 of 112 visits met their promises. Wiring both gateways to both hosts let each serve 56 requests and all 112 arrived on time. Keeping every host small worked once the gateways could share capacity. [Module coverage and remaining gaps](application-module-review.md)

### Everything app · Pack Rae’s latest plans

Open [Batch study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=batch). The 102-building hybrid runs its usual publishing, video, links, search and feed traffic alongside 112 schematic visits. The Plans building selects the requested owner’s rows by most recent save and limits the list before any engine lookup. The latest four are Beacon, Arrow, Frame and Moth. They reference engines 17, 7, none and 7. Some callers want the latest plan in 325 ms. The four-plan promise is 365 ms.

| Engines fitting | Schematic visits on time / 112 | On time across all services |
| --- | ---: | ---: |
| Starter with one-at-a-time Calls on app and app-2, and the 4×5 conditional roof on app-4 | 47 | 1,877 |
| Set app-2’s Engines Call to Batch keys | 68 | 1,898 |
| Batch app and app-2, and keep the size Filter on app-4 | 110 | 1,939 |
| Starter with Batch keys also fitted to app-4’s single-plan path | 45 | 1,875 |

All four runs cost $6.42. On app-2, Dev #198 gets the correct four plans in 528 ms with three Engines queries. Selecting **Batch keys** on that same Call delivers the same page in 324 ms. Plans uses one query and sends four rows. Engines goes from three bookings and three rows to one booking and two rows. The batched rows arrive in the order 7, 17. Pack restores 17, 7, empty, 7 in the Plans page. SQL service falls from 400 to 203 ms, wire time from 42 to 32 ms and CPU time rises from 56 to 72 ms. This uses a set predicate such as PostgreSQL `IN` and restores the list explicitly at Pack. [Repeated queries](playtests/node-platform/batch-study/repeated-queries.webp) · [Same ticket after batching](playtests/node-platform/batch-study/batched-query.webp) · [PostgreSQL comparison predicates](https://www.postgresql.org/docs/current/functions-comparisons.html) · [PostgreSQL row ordering](https://www.postgresql.org/docs/current/queries-order.html)

The 4×5 circuit on app-4 has a **More than one row?** Filter and an Engines Call on each outlet. Paulo #136 takes Yes and gets all four plans in 337.33 ms. Bea #264 takes No. Her latest plan reaches her in 323.65 ms. Switching that outlet’s Call to Batch keys gives the same answer and the same one Engines query in 333.65 ms. She misses the promise because collecting a single key adds 10 ms of Node.js time. This larger roof carries more belt and Filter work without adding an execution slot. [Active 4×5 roof](playtests/node-platform/batch-study/active-roof.webp) · [One plan](playtests/node-platform/batch-study/one-plan-bypass.webp) · [Unnecessary collection](playtests/node-platform/batch-study/unnecessary-batch.webp)

Cut app-4’s Engines lead before the first page. Paulo #136 gets no partial delivery, and Pack reports its missing result at 195 ms. Restoring the lead returns the requested page in 337.33 ms. Moving app-4 across the same site keeps all 112 replies, routes and measured times. Raising both promises to 650 ms changes the starter to 112 timely with identical work. The Articles and Authors simulation check uses the same Calls and a zero-valued author key, restores a checkpoint after the first row of a train, and cuts the second row on the same cable. Pack never sends the partial page. Tables in the study are read-only. The adapter charges each row as one transfer and the external reply is one assembled page. [Cable cut](playtests/node-platform/batch-study/cable-cut.webp) · [Same ticket after repair](playtests/node-platform/batch-study/cable-restored.webp)

Played the production build at 1520 × 940 and 1.25 device pixel ratio. Verified the batch fitting after reload, stepped the larger live roof and replayed the same pinned visits after refitting or repairing. Opened the conditional roof and followed its SQL receipt on both sizes and both site layouts. [Full hybrid floor](playtests/node-platform/batch-study/hybrid-floor.webp)

In a model-only run, the same three-roof setup reached 111 timely schematic visits and 1,944 across all services after adding the fitted compact handler and its two SQL cables to the already installed app-10. Reusing one host helped the gateway share the work at the same lease. Wiring and selecting an additional host still matters when a query gets cheaper.

### Everything app · How long should a Call wait?

Open [Deadline study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=deadline). The 101-building hybrid has its usual services and 160 launch briefings. On-premises feed traffic shares the posts replica at reader-6. The spare is a full-size second follower of the posts writer with its own connection pool. On app-4’s 4×6 briefing roof, the first Call can stay on reader-6 until an answer arrives or use its Miss belt to reach the spare. Pack still needs a headline and a post page, and the customer’s promise is still 320 ms.

| App-4 fitting | Correct and timely on app-4 / 40 | Timely briefings / 160 | Replies ignored after expiry at reader-6 |
| --- | ---: | ---: | ---: |
| Wait for reply, with Refusal to Miss | 16 | 66 | 0 |
| 106 ms read deadline with spare on Miss | 20 | 70 | 28 |
| 40 ms read deadline with spare on Miss | 29 | 79 | 40 |
| First Call goes to the spare | 29 | 79 | 0 |

The lease was $6.21 in all four runs. Baseline Bea #1740 receives the right posts at 350.17 ms. A 106 ms deadline takes Miss, the spare returns those same posts, and the headline leaves Pack in a complete briefing that reaches Bea in 313 ms. Her original replica returns a pool refusal after the Call has left, and the old reply is ignored. For #1732 the first database actually starts its booked query at 18,188.50 ms after the caller moved on at 18,175.67 ms. Its result still travels back over the installed lead. The 40 ms fitting sends all 40 requests to the spare after starting them at reader-6. Sending the first Call straight to the already-wired spare reaches Bea in 196 ms and frees reader-6’s pool for other clients. [Original receipt](playtests/node-platform/deadline-study/wait.webp) · [Same customer using the spare](playtests/node-platform/deadline-study/deadline.webp) · [Replica counters](playtests/node-platform/deadline-study/ignored.webp) · [Direct route](playtests/node-platform/deadline-study/direct.webp)

Holding reader-6 before Bea’s Call produces an explicit local refusal. The spare answers in 207 ms. In the model, severing the lead one millisecond after dispatch loses the original message and the Call still waits to its deadline. The replica shows 23 deadline expiries and 22 ignored return messages for that shift. Without an attempt deadline, severing Bea’s lead during the query gives a failed visit. Cutting only the spare’s replication returns posts 10, 9 and 8 in 313 ms. Bea was owed 19, 18 and 17, so the fast fallback is stale. [Local refusal](playtests/node-platform/deadline-study/refusal.webp) · [Stale spare](playtests/node-platform/deadline-study/stale.webp)

Played the same pinned briefing, direct alternative and replication cut at 1520 × 940 and 1.25 device pixel ratio. Reload retained the fitted deadline. Opened the roof and followed a briefing on both board sizes and both site layouts. Moving app-4 within the same site preserves its reply values, times and route. Changing only the promise preserves measured work and can turn a late result into an on-time one. The shared test restores the engine with several SQL attempts in flight, tests a reply at the deadline and exercises the same fallback on both posts and headline reads. The fitting applies to the programmable SQL reads in the large lab. It leaves committed writes and their acknowledgements under the existing rules. [Live fitted roof](playtests/node-platform/deadline-study/active-roof.webp)

### Everything app · Who should get the short timeout?

Open [Rollout study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=rollout). During the public rush, Jo opens the feed to see the latest rocket schematics within 200 ms. Both gateways send feed visits to local Node.js roofs, and all 13 of those roofs initially query one posts replica. The 101st building is a streaming spare with its own two-connection pool. Its six installed app leads serve one gateway bank. The ordinary publishing, chat, video and search traffic runs alongside the 465 feed visits. The study uses the existing installation, SQL operation, Call deadline and score. The new **Open feed** tally counts this endpoint independently of chat and subscriptions.

Choose **Feed pilot · app-15**, advance to 20 s and pin its last call, Jo #1703. Finish the shift. On the first Call, open **SQL options** and try 10 ms on that roof. Replay, then use **Manage handler → Copy handler to 12 peers** and replay again. The original query keeps using the reader and its return cable after a deadline. An expired Call can book more work at the writer before that first reply arrives. [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) · [Google SRE on preventing cascading failures](https://sre.google/sre-book/addressing-cascading-failures/)

| Feed placement and fitting | Timely feeds / 465 | Jo #1703 | Late replies ignored at reader-6 | Writer pool timeouts |
| --- | ---: | --- | ---: | ---: |
| Reader-6, wait | 275 | Late · 279.97 ms | 0 | 0 |
| 10 ms on app-15 | 289 | On time · 176 ms | 38 | 0 |
| Same fitting on all 13 hosts | 264 | Late · 301 ms | 463 | 35 |
| App-15 queries the warm spare directly | 306 | On time · 147 ms | 0 | 0 |
| One gateway bank queries the spare directly | 463 | On time · 147 ms | 0 | 0 |

Every row costs $6.208 and returns posts 19, 18 and 17 to Jo. The selective timeout dispatches Jo’s writer Call at 19,489.5 ms. The fleet rollout reaches the same Call at the same instant and makes Jo wait another 125 ms in the writer pool. Request #1713 can be followed from the writer’s pool timeout. The accompanying captures show the same pinned visit, the 463 unused responses and the capacity of the real writer. [Pilot receipt](playtests/node-platform/rollout-study/pilot.webp) · [Fleet receipt](playtests/node-platform/rollout-study/fleet.webp) · [Reader counters](playtests/node-platform/rollout-study/reader.webp) · [Writer queue](playtests/node-platform/rollout-study/writer.webp)

To share the load, start with the pilot’s original handler. Point its first Call’s **SQL lead** at `posts-spare`. Carry that handler to `app`, `app-3`, `app-7`, `app-9` and `app-13`. Those roofs already have spare leads. The same gateway bank sends 233 visits to the spare while the other sends 230 to reader-6. An independent run with 10 ms fallbacks on just the six apps makes 362 timely; 233 of its original replies are ignored. In the direct-spare run, #940 and #1052 are still refused by app-2. Use **Host → Add Node.js floor** there and replay. Both floors run the same program with a combined 24 admissions per second. All 465 feeds are now on time for $6.275. [Hybrid floor](playtests/node-platform/rollout-study/floor.webp) · [Balanced routing](playtests/node-platform/rollout-study/distributed.webp) · [Spare connections](playtests/node-platform/rollout-study/spare.webp) · [Two-floor host](playtests/node-platform/rollout-study/two-floors.webp)

Cutting the spare’s **replication** lead at 2 s leaves Jo’s query at 147 ms. It returns only posts 2 and 1. Desktop play at 1520 × 940 and 1.25 DPR covered the single pilot, fleet copy, individually carried spare bindings, and the replication cut. Reload retained both the copied deadline and the individually carried SQL lead. Owned machines show the actual floor number on a receipt. Cloud machines keep the Pod label. Opened the pilot and traced a feed on both sizes and both site layouts. [Work on the pilot roof](playtests/node-platform/rollout-study/active-roof.webp) · [Stale spare](playtests/node-platform/rollout-study/stale.webp)

Moving app-15 over 700 world units on the same deck produced identical paths, times and payloads in the model. Changing only the feed promise to 400 ms raised the selective run to 440 timely with identical work. The independent headline request #39 still gets its correct v1 in 58 ms. The installation is declarative. Scheduling, transport, per-pool admission and freshness all come from the same rules as the standard floor.

### Everything app · Which roofs can reach the spare?

In [Rollout study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=rollout), point app-15’s first Call at `posts-spare`. Keep Refusal to Miss and the fallback Call to the posts writer. On the same installation, five peers have the spare lead. Seven in the other gateway bank still use reader-6. **Manage handler** shows the five peers eligible for bulk copy and names the seven missing routes. A power cut or read hold can stop service on an installed route. **Carry handler** still lets the player stage one fitting on a roof and wire it afterward.

| Spare held at 12 s, 101-building hybrid | Correct and timely feeds | Jo #1703 | Writer pool timeouts |
| --- | ---: | --- | ---: |
| Fit the spare handler everywhere by hand | 271/465 | Late · 297.97 ms | 35 |
| Bulk copy to the five peers with installed routes | 459/465 | On time · 166 ms | 0 |

Jo’s spare Call refuses locally because it is holding new reads. The real writer Call returns posts 19, 18 and 17 in both replays. In the first build the seven missing spare leads also send work to the writer. Across the same shift, 383 feeds reach the writer instead of 153, and 177 wait for SQL instead of eight. Ivo #831 already has a query at the spare at 12 s. Holding new reads lets it finish in 147.46 ms. Powering off the same machine interrupts it. A separate cut to the replication lead leaves the query available but returns older records. [Rollout preview](playtests/node-platform/wired-rollout/preview.webp) · [Writer queue result](playtests/node-platform/wired-rollout/blind.webp) · [Same request on the selective rollout](playtests/node-platform/wired-rollout/jo.webp)

The production desktop pass copied the handler, checked Undo and reloaded the fittings. Selective rollout kept the second gateway bank on reader-6. The independent engine pass reproduced the customer trace after moving the spare by more than 1,600 world units and after restoring the same in-flight shift. A 150 ms promise changed the verdicts for the same measured work. Audience study exercised the operation with a named subscriber inbox. Next, vary the crowd's repeated reads of a single author and see whether a local replica helps before adding new cache behavior. [Read hold on the floor](playtests/node-platform/wired-rollout/hold.webp)

### Everything app · Who copies Kit’s post?

Open [Audience study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=audience). In the 100-building hybrid shift, eight workshops with 16 followers publish before Kit posts to 256. Ada then posts again. From 12 s, crews ask for their newest three schematic posts within 240 ms. Sol follows the workshops. Jo follows the workshops and Kit. Chat sessions use a different gateway. Video, search and publishing still run on the floor.

The primary saves each original and sends its publication to Kafka on an installed cable. The subscriber inbox reads the log on its own lead. Its worker spends 20 ms per recipient entry, and each completed insert opens that post to the recipient immediately. The inbox has its own **Prepare lists through** setting. The Node.js Call can separately select followed authors above an audience size. Its SQL query pays for each author it looks up. **Pack** merges the actual pages, deduplicates post IDs, and returns the newest three. The customer checks the exact IDs at the opening of the visit.

| Build on the 100-building hybrid | Correct and timely feeds | Inbox writes | Jo #785 |
| --- | ---: | ---: | --- |
| Prepare every list, read inbox only | 84/126 | 400 | 47 ms, posts 8, 7, 6 |
| Pull every followed author from PostgreSQL | 2/126 | 0 | 316.78 ms, posts 10, 9, 8 |
| Prepare through 16, pull above 16, merge | 125/126 | 144 | 180 ms, posts 10, 9, 8 |

At 12 s the original inbox has completed 277 writes with 123 still queued. Rae #795 returns posts 9, 8, 7 in 185.11 ms through the pilot's hybrid read while the worker is still copying Kit for everyone. Set the inbox cutoff to 16, then copy the pilot's fitted handler to the other serving roof. On replay, Rae gets inbox posts 10, 8, 7 and Kit's post 9 from SQL. The same ticket receives 10, 9, 8 in 191.11 ms. Sol's corresponding page correctly contains 10, 8, 7. [Inbox backlog](playtests/node-platform/audience-study/queue.webp) · [Rae before](playtests/node-platform/audience-study/stale.webp) · [Rae after](playtests/node-platform/audience-study/recovered.webp)

Leaving authors with 17–256 followers outside both routes serves only 15 correct timely pages. Looking up authors already copied to the inbox returns the correct IDs when it completes, but the SQL and roof work pile up. Cutting only Kafka's lead to the inbox just before 9 s leaves 128 earlier writes and removes Ada's last post from Jo's reply. The SQL Call still gets Kit in the same 180 ms trip. Pull-all shows 105.78 ms of SQL wait on Jo, in addition to 164 ms of query service. The mixed build costs the same installed lease. The pool and replica behavior still come from the existing service and cable rules.

Desktop replay covered the four site and size combinations, a saved pair of handlers, and cutting Kafka's inbox lead at 9 s. Reconnecting at 13 s recovered 102 of 126 visits by their deadlines. The model moved the pilot over 700 world units without changing receipts. Changing only the deadline to 1,000 ms accepted the remaining late feed with identical work. Restoring during an inbox insert reproduced the result and queue. The shared-engine test repeats the same operations for distinct museum and archive audiences, and cuts just the application's inbox cable. Its materializer still finishes the two admitted copies. [Fitted roof](playtests/node-platform/audience-study/roof.webp) · [Integrated floor](playtests/node-platform/audience-study/floor.webp)

### Everything app · One collection, two requests

[Play the live newsletter](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=audience) · [Add the launch headline](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=audience&round=2) · [Fitted branch](playtests/node-platform/collection-endpoint/filter.webp) · [Posts-only receipt](playtests/node-platform/collection-endpoint/posts.webp)

Use the same 100-building hybrid and the same follows as the first Audience shift. The live newsletter and feed ask for the newest three followed posts. Keep the inbox limit of 16 and copy the pilot's handler to the other serving host. Round 2 keeps all 126 visits and has 14 people request the headline as well. Both ticket shapes use the same **Open collection** handler on each Node.js roof. Leave traffic at 1× for this comparison.

| Same Round 2 offers | Posts only · 240 ms | Posts and headline · 360 ms |
| --- | ---: | ---: |
| Carry the first round's program | 112/112 | 0/14 |
| Fetch the headline replica for every request | 65/112 | 5/14 |
| Check the ticket, then use the replica when requested | 105/112 | 10/14 |
| Same program with the headline replica streaming commits | 105/112 | 14/14 |
| Cut only the pilot's app → headline replica lead | 104/112 | 7/14 |

Bo #1425 reached Pack with the right post IDs and no headline at 200.63 ms. Fit **Headline requested?**, let only Yes reach the extra Call, and place Pack on the common return. With streaming commits, the same request returned headline v4 and posts 10, 9, 8 in 265.63 ms. Cutting just the headline lead stopped Bo after 215.63 ms. Sol #1423 still got his three posts in 188 ms on the same app. Sol's page excludes Kit. Jo #1216 had previously received v3 when v4 was due, even though the query completed in 236.25 ms. [Bo before](playtests/node-platform/collection-endpoint/before.webp) · [Bo after the cable cut](playtests/node-platform/collection-endpoint/cut.webp)

On desktop at 1520×940 and DPR 1.25, Undo and reload restored 105 and 14 timely replies. The round selector kept the same roof and inbox setting. Replaying Round 1 after adding the Filter returned 124/126 at the first deadline. In the engine comparison, moving the pilot from (1264, 176) to (64, 64) left routes, components, timestamps and cost unchanged. Giving the seven remaining late posts a 1,000 ms promise accepted the same work. The independent museum/archive test sends followed and public tickets from Lee and verifies that seeing a newer public post does not make a correct personal page regress.

### Everything app · One finished reply train

[Audience study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=audience) · [Fitted press after roof resize and reload](playtests/node-platform/assembler-trains/saved-fitted-roof.webp)

The fitted press takes named inputs from the pallet. In the 100-building hybrid, its **Newest posts** recipe uses the separately labeled results from the subscriber inbox and the original posts table. Comparing the same 126 visits with the measured train transfers enabled gives 84 timely with 400 inbox writes for push-all, 2 timely with no inbox writes for pull-all, and 114 timely with 144 inbox writes for the hybrid. Jo #785 receives a stale page in 64 ms with push-all, the correct page in 355.83 ms with pull-all, and the correct 10, 9, 8 train in 190 ms with the hybrid. Sol's empty high-audience page is still a valid input.

In Round 2, both fitted roofs call the headline replica only for the combined tickets. With streaming commits they deliver 14/14 briefings and 73/112 posts-only replies on time. Bo #1425 receives headline v4 and posts 10, 9, 8 in 235.17 ms. Cutting the pilot's headline lead leaves both post inputs intact and stops that request at its missing Headline slot. Repairing the lead returns the four-car reply again. [Briefing receipt](playtests/node-platform/assembler-trains/assembled-briefing.webp) · [Missing headline](playtests/node-platform/assembler-trains/missing-headline.webp)

In Batch study, Dev #198 receives Beacon, Arrow, Frame and Moth in 324.75 ms. Plans returns four rows, Engines returns two distinct rows, and the finished response has four cars in Plans order. Frame still has no engine. Arrow and Moth both retain engine 7. Each public car arrives 2 ms after the preceding one. In the engine replay, cutting the public lead after the first arrival gives exactly one failed response with one car received. Restoring an uncut checkpoint reproduces the full reply. Moving the buildings and changing only the deadline preserves the measured routes, payloads and work. [Finished train leaving Reply](playtests/node-platform/assembler-trains/batch-train-in-motion.webp) · [Both table trains and final receipt](playtests/node-platform/assembler-trains/batch-table-trains.webp)

### Everything app · Where should the article read go?

[Play the 100-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [Replica returned v1](playtests/node-platform/collection-endpoint/article-stale.webp) · [Primary returned v2](playtests/node-platform/collection-endpoint/article-fresh.webp)

The standard 2,406-offer shift now sends both former article read streams to **Open article**. At standard traffic, bind the app-2 Call to **Replica**, step to 6 s and pin #366. The existing follower returns v1 in 47 ms against the requested v2. Keep every cable and fit the same Call to **Primary**. Replay the pinned offer. It returns v2 in 147 ms against 200 ms. The app and gateway stay the same. The fitted destination selects the store on both runs. The app's menu has one article endpoint, and the primary fitting survives reload.

[The endpoint audit](everything-app-contracts.md) covers the Campaign, Tutorial, reachable practice and the legacy City service models. Saved designs with two edited circuits for one endpoint show both as refit choices. The desktop import selected the old briefing, undid it, then selected the old article replica route from the same host. A split briefing already in flight kept its original grid after a checkpoint restore. Its 197 ms receipt retained both returned values.

### Everything app · Save Rae’s refits

[Play Refit on the 102-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=refit) · [Late write](playtests/node-platform/schematic-refit/late-write.webp) · [On-time write](playtests/node-platform/schematic-refit/on-time-write.webp) · [Saved plan variants](playtests/node-platform/schematic-refit/refitted-plans.webp)

Rae sends four saves at 8.5 s and visits the schematic library throughout the shift. **Save schematic** and **Open schematic** run on the same three Node.js hosts. A wired Plans vault handles both, and a separate Engines vault supplies referenced parts. The original page includes Moth with engine 7 and its purple pipe. After the refits, Moth uses engine 17 and a green pipe. Arrow drops its engine reference. The query still asks for Rae’s newest four plans.

| Same offers at 1× | Correct reads within 240 ms | Durable receipts within 80 ms | Lease |
| --- | ---: | ---: | ---: |
| Starter scan | 0/27 | 4/4 | $6.417 |
| Add the owner index | 20/27 | 3/4 | $6.417 |
| Index, three processor floors on app and app-4 | 27/27 | 4/4 | $6.683 |
| Index, three floors on app and keep app-4 serving writes | 27/27 | 4/4 | $6.550 |

Rae #195 got the same page in 252 ms with a scan and 217 ms with the index. Plans examined 39 rows or four, and both results used four row packets and two more for Engines. The vault writes take 7 ms with the primary index and 16 ms with the owner index fitted. Moth’s indexed save #635 waited for SQL and then spent another 5.19 ms waiting for Node.js on return. A third processor floor removed that CPU wait and delivered the receipt in 79 ms. Its actual commit stayed at 8.558 s.

On desktop at 1520×940 and DPR 1.25, replay, Undo and reload kept the expected fits and request identities. The cheaper build routes the page requests away from app-4 while it keeps accepting saves. The routed late page #2136 took 241.52 ms with an index and two floors there. The three-floor alternative returned its identical components in 225 ms. At close, #2437 showed Vane and Moth with engine 17, Frame with engine 7 and Arrow with no engine. The standard starter and an all-passing indexed design were also exercised on 60 and 100 single-site and hybrid layouts. At 4×, the cheaper hybrid build delivered 107/108 pages and the same four timely saves. Moving app’s read handler to app-3, with two floors and two new vault leads, reached 108/108 at $6.617. Rae #1353 took 217 ms instead of 241.88 ms, with identical parts. [Read rush](playtests/node-platform/schematic-refit/read-rush.webp)

A short Plans power cut before the third commit retained the first two rows, lost their acknowledgements, and left the other two unapplied. A later power cut lost two acknowledgements while all four refits survived and the same later page was correct. Moving the buildings farther apart preserved the timestamps, routes and cost. Changing customer promises only changed the verdicts. A shared-engine test repeats the same commit, connection wait, schema rejection, checkpoint and power-cycle checks with Articles and Authors.

Refit uses the shared row store, the SQL connection pool and the ordinary Call and acknowledgement path. It plans variable row work when a connection becomes available. The earlier read-only exercises still use their original fixed SQL service estimates.

### Everything app · Preserve the flight record

[Play Flight record on the 102-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=flight-record) · [Fitted save roof](playtests/node-platform/flight-record/left-plans-call.webp) · [Moth reads the changed engine incorrectly](playtests/node-platform/flight-record/moth-reference.webp) · [Moth's saved copy](playtests/node-platform/flight-record/moth-embedded.webp) · [Vane's live engine](playtests/node-platform/flight-record/vane-reference.webp)

Rae signs off Moth with the green engine 17 at 5.5 s and saves Vane as an editable plan at 6.5 s. Both save tickets supply the same engine and key. At 12.5 s she refits engine 17 with a purple pipe. Moth's flight record must still show green. Vane must pick up the shared edit. Both reads use Open schematic with the plan's address and requested fields. The caller's flight record specifies the owed parts independently of what either vault stores.

| Same shift and hardware | Timely reads | Timely saves | Moth after the edit | Vane after the edit |
| --- | ---: | ---: | --- | --- |
| Keep both references | 15/28 | 3/3 | Purple | Purple |
| Copy both submitted engines | 15/28 | 3/3 | Green | Green |
| Copy the signed engine and keep the draft reference | 28/28 | 3/3 | Green | Purple |

**Save roof** opens the left Plans Call on the 6×5 program. The customer stamp takes the preserve branch. Fitting **Copy submitted component** there stores five supplied engine fields in Moth's Plan row. Vane's Call stores the key. The separate Engines Call updates row 17 once. The same three commits get their receipts in 74, 74 and 70 ms at a $6.483 lease. The selected Plans Call links to Moth's receipt #403, which names the representation the vault stored and links to the latest pickup.

On the same roof and deadline, #2436 received Moth's wrong purple pipe at 84 ms with the reference. With the copy it returned the green pipe in 76 ms. Engines received no query. Copying Vane's engine made #2437 arrive in 76 ms with a stale green pipe. Leaving its reference in place gave it the purple pipe at 84 ms. Vane's first read #555 shows the green engine before the edit. That comparison explains why the faster reply can be wrong and why a signed record can survive a dependency failure.

On a model replay with both read leads to Engines cut at 16–17 s, Moth #1409 still received green in 97 ms. Vane #1410 reached Plans and could not finish packing the missing engine. After repair, both plans read correctly. Changing only the promise from 240 to 40 ms altered the verdicts with identical routes, timings and results. Doubling the drawn spacing left the work and lease unchanged. At 4× schematic read offers, the same hybrid gave 108/112 reads and 3/3 saves. Three floors on each read host met all 112 at $6.683 in a model replay.

Desktop playback at 1520×940 and DPR 1.25 verified the four floor variants, saved fits and the pinned before/after receipt. A second player independently tried copying both plans and reached 28/28 after refitting the draft Call. An independent Editions and Profiles engine fixture verifies the durable copy, the live reference update, a misrouted edit and a restored in-flight save. The current study measures SQL work, cable trips and the returned parts. Extra storage bytes per copied field are outside the current model.

### Everything app · Replay the same outage

[Play the 100-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=outage) · [Cut at 13 s](playtests/node-platform/outage-study/cut.webp) · [Cloud receipt](playtests/node-platform/outage-study/failed.webp) · [Local receipt](playtests/node-platform/outage-study/recovered.webp)

Mission relay asks what can serve a crew when a route disappears. Here the WAN cuts at 12 s and reconnects at 20 s. Keep the same 2,406 public offers and compare a larger cloud pool with a complete local route. The selected uplink still reports port power online while its trunk is cut. **Compare without cut** and **Repeat with cut** keep the current fittings. Replaying a fitted installation during the cut restores its intended switches for the start of the new run, then repeats the scheduled failure.

| 100-building hybrid · 30 s | Timely playbacks out of 600 | All timely out of 2,406 | Lease |
| --- | ---: | ---: | ---: |
| Connected starter | 532 | 1,809 | $6.150 |
| Same build with WAN cut | 421 | 1,674 | $6.150 |
| Extra ready and billed Pod on app-8, same cut | 421 | 1,674 | $6.217 |
| Fit playback on app-10, same cut | 468 | 1,722 | $6.150 |
| Fit playback on app-4, app-10, app-12 and app-16, same cut | 507 | 1,775 | $6.150 |

At 13 s open app-14's latest playback receipt and pin #792. It reached object-7. The WAN cut interrupted the return after 119 ms total. The four-host build brought the same request through gateway-2, app-10 and object-5 in 47 ms against 200 ms. It also lifted publishing from 566 to 572 timely replies. The local build changes which applications contend for the owned CPUs. Another 93 playback requests still missed a promise across the full shift.

Repeated the path at 1520×940 with DPR 1.25 and verified saved fittings, Replay, an online WAN at close and a separate control run with no cut. The 60-building hybrid reached 524/600 playbacks with the cut. In the single-site 100-building build, losing gateway-2 kept all 600 playbacks timely and reduced timely feed reads from 35 to 23. The surviving routes and data freshness matter independently. In matched simulation runs, small and large clock steps, JSON checkpoints before and through an interruption, manually scheduled equivalents and moving buildings preserved the measured timing. The synthetic engine test also retains an intentional manual cut after the scheduled repair time.

### Everything app · Which writes need a second copy?

[Play the 100-building hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=receipts) · [Primary receipt](playtests/node-platform/receipt-study/local.webp) · [Fitted Call](playtests/node-platform/receipt-study/roof.webp) · [Standby confirmation](playtests/node-platform/receipt-study/confirmed.webp)

Two launch sites gives crews different receipt promises. Here a headline needs a confirming replica in 240 ms. A short link needs a durable primary receipt in 167 ms. Two existing three-floor hosts handle both endpoints alongside their usual traffic. The footer tracks each promise over 29 offers on the same 30-second floor.

| SQL defaults and fitted Calls | Headlines correct and timely | Short links correct and timely |
| --- | ---: | ---: |
| Primary receipt for both | 0/29 | 29/29 |
| Replica confirmation for all SQL writes | 29/29 | 0/29 |
| Only app waits for a replica on publishing | 14/29 | 29/29 |
| Both publish handlers wait for a replica | 29/29 | 29/29 |
| Replica default with both short-link Calls fitted for primary receipts | 29/29 | 29/29 |

Pinned headline #78 returned a primary receipt in 154.35 ms and missed the second-copy promise. The fitted Call committed on the same writer at 633.35 ms, applied at the standby at 656.35 ms, confirmed back at 659.35 ms and delivered in 180.35 ms total. The short link #79 still returned in 147 ms. Cutting the replication leads at 12 s until 20 s withheld eight promised receipts. The primary kept their commits and other writers could still confirm their own work. A deliberately shortened Intake-to-Reply circuit reached Reply with no result and left the database untouched.

Production desktop exercised the fitted handlers and saved replay on all four size and site variants. The independent workload used a location update, an ordinary publication and the same shared transport. Moving a replica onto the cloud platform introduced real forward and return crossings. Cutting the return after apply left both copies and lost the confirmation. Changing only the customer's requirement changed the verdict with identical stored data, calls and timestamps. The [shared clock and receipt test](../../app/src/lib/game/__tests__/simulation-engine.test.ts) covers restoring in flight and cutting the confirmation.

### Everything app · An empty page can still be stale

On the 100-building hybrid, open **Open feed** on app. Point Intake at an Empty Reply. Nia’s #163 came back in 26 ms with 14 ms on the roof and 12 ms on the real cable path. No storage query ran. The customer was owed posts 2 and 1, so the empty page was stale. Reload preserved the fitting. An independent shared-engine check uses the same circuit before and after the first post. The first caller gets an on-time empty page. The later caller gets a stale page in the same amount of time. [Nia’s receipt](playtests/node-platform/module-review/empty-reply.webp) · [Application module coverage](application-module-review.md)

### The museum’s launch tickets · Resize the running service

Drag from 4×4 to 3×3. The starter still gives six visitors their kits and makes six origin reads, above the allowance of one. Fit a cache Call, send misses along a belt to PostgreSQL and share the storage return lift. All six get the right print with one origin read. Warm copies take 24.25 ms. The same nine sockets carry into the next goal. [Drag preview](playtests/node-platform/campaign/dragging.webp) · [Compact route during replay](playtests/node-platform/campaign/compact-in-flight.webp)

Bo and the last visitor get fins v1 after the nozzle update. Fit Purge. All five now receive the right print with two origin reads. The same fitted roof clears the remaining three goals by giving the two editions separate addresses, using LRU for the visitor who needs fins, and switching to FIFO when the last visitor needs the nozzle. Both last shifts fall from four origin reads to three when the cache keeps the needed edition. [Stale delivery](playtests/node-platform/campaign/carry-loss.webp) · [Nozzle after purge](playtests/node-platform/campaign/purge-win.webp)

Expanding the compact layout by a row blocks the storage Call at socket 9 because its send well would leave the rim. In the third goal, a separate 4×5 circuit fits the Filter to split writes and cache reads. Repositioning the bottom Call requires a longer belt. The same cold print takes 78 ms instead of 77 ms, both within 80 ms. [Blocked Call](playtests/node-platform/campaign/blocked.webp) · [Expanded roof during a write](playtests/node-platform/campaign/expanded-in-flight.webp) · [Closed service floor](playtests/node-platform/campaign/compact-service-floor.webp)

Verified at 1440 × 900 and independently at 1520 × 940, both at 1.25 device pixel ratio. Pointer and keyboard resizing, blocked drags, Escape, Starter, Undo, reload, replay and goal carry preserved the relevant fittings and links. A follow-up also reached 8×8 and kept all sockets reachable at Fit. At maximum zoom an extreme side socket may need a small pan. Identical routing on the initial museum and Rae’s kit service retained delivery times, cargo and verdicts after adding an empty row and column. The shared engine test restores an unrelated library’s rectangular program from a checkpoint, and the rendering test checks its physical edge and cable anchors.

### Fleet contract · Capacity and coverage on the platform

[Play all four contracts](http://localhost:5173/campaign?chapter=fleet-contract&goal=1) · [Forecasts and alternatives](scripts/fleet-contract.md)

Orders, the bill, forecast switching and equipment adjustments now stay on the floor. Raising coverage from zero to two reduced 12,271 credits to 12,151 with service unchanged at 99.68%. At day 91, nine of sixteen lots still shipped in the first hour. Advance booking with warm hosts cut the shortage from seven hours to one. In Rapid growth, raising the rental ceiling from ten to twelve cut 192 hours short to seven. Changing renewal alone reduced the last bill from 17,059.42 to 12,439.42 credits.

Replayed all four goals and reload on the production desktop build. Verified 147,720 forecast hours, actual hourly spending, a second independent schedule, and the 99.795% near miss against 99.8%. The remaining separate Node.js roof option covers 27 goals across six scenarios.

## From the Tutorial to the night shift

[Build the first server](http://localhost:5173/tutorial?lesson=kits/first-server/1) · [Open the tutorial roof](playtests/node-platform/15-tutorial.png) · [Compare the Campaign](playtests/node-platform/09-kit.png)

The guided installation wires three buildings and fits the missing Reply. A save and two reads reached the pilot, with the read taking 53 ms. On the Campaign floor both empty tickets initially skip the lookup. Sending them to Call raised correct trips from 1/3 to 3/3. All 55 editable practice and bonus paths tested had a failing starter and at least one passing installation. Seven guided lessons passed through their desktop controls.

The 4×4 migration exposed a placement trap in Six launch crews. A newly fitted Pack sent its first receipt off the belt. Replacing a belt with Pack now keeps its direction. All seven orders passed and the last pickup took 189 of 205 ms. The museum returned 2/4 with a reused address and 4/4 with separate editions. Launch replays went from 1/4 to 4/4 timely previews after routing the Preview stamp to the priority Call. The queue still acknowledged all eight jobs in both runs.

### Reading the local file

[Watch the change](recordings/kit-inserts.mp4) · [A at 123 ms](art/kit-file-A.webp) · [B at 123 ms](art/kit-file-B.webp)

Pause the second goal at 123 ms. A committed a nozzle at 42.25 ms. B is cloning fins from its own file. Wiring a rented table while keeping SQLite in charge still earns 1/2. Removing the local modules lets both hosts use the wired table and earns 2/2. The accepted read takes 57.25 ms. The player can also switch roofs with the cursor fixed and compare the two visible rows.

Reran the Tutorial and all four goals with changed names, IDs, goal numbers and grading thresholds at seeds 17 and 7143. Work, timings, visible stock and readings stayed fixed. A separate test changed only the supplied v2 insert to a capsule. The store and both reads carried the capsule, while the crew still expected a nozzle and scored 0/3. Repeated the identity check across the shared path profiles including caches and sharded storage.

## Rae’s kit service

[Start at the night shift](http://localhost:5173/campaign?chapter=kit-service&goal=1) · [Watch the opening repair](recordings/kit-roof.mp4) · [See the layout](node-platforms.md#programming-the-roof)

Played all four goals with fresh browser saves and the actual Campaign controls on desktop and phone. Seed 7143, no warmup. Each goal starts at 0 ms with the previous physical build. The fixed orders run to completion. Each deadline starts with its own dispatch. The measurements below follow the starter Filter with both exits routed through the same Call after the first repair.

| Shift | Previous build under the new orders | Change and measured result |
| --- | --- | --- |
| Night | 1/3. SQLite A commits at 42.25 ms. Rae has the receipt at 49.25 ms. Both empty tickets reach Reply without a lookup and stop at 84.5 and 149.5 ms. | Point Empty down-right. Both pickups bring back the nozzle. 3/3, 49.25 ms each, no rental. |
| Second host | 1/2. Counter B returns fins from its own file in 49.25 ms. Removing SQLite alone loses both trips. | Place PostgreSQL and connect the fiber. One lane gives 2/2 in 57.25 ms each for 11 credits. |
| Twelve crews | 4/14. Kit 4 waits 34 ms for disk and arrives 1.25 ms late. | Add a second disk lane. 14/14, slowest 67.25 ms, 14 credits. |
| Launch bell | 20/22. Kit 20 arrives 16.2 ms late. Limiting the pool to one connection leaves a lane idle and drops the score to 12/22. | Four open connections give 22/22, slowest 347 ms against 350 ms, still 14 credits. |

The shortest route removes the Filter and runs Intake → Call → Reply. At the same seed it serves the four workloads in at most 47.25, 55.25, 65.25 and 343.25 ms per trip with the same equipment changes. A Turn in place of the Filter and a separate Call on each branch also pass. These alternatives were measured through the board adapter. Retain the simpler solution. Unneeded work has a small but measurable cost.

The first browser pass exposed a receipt covering the view buttons. After moving them, checked the two counters, the failed pickup, Undo, reload, goal carry and the saved final installation. At 1.25 and 2.625 device pixel ratios, the sampled belt and pallet edges shared the same physical pixel grid before and after resize. Renaming and reordering the board preserved the journal. Raising the score threshold changed the verdict while leaving calls, marks and customer readings intact.

The revised installation uses a new set of checkpoint keys. An earlier completion without a conveyor program cannot clear these goals. Fresh-player comprehension of the route buttons remains untested.

## The blueprint depot

[Open the depot](http://localhost:5173/campaign?chapter=blueprint-depot&goal=1) · [Follow the return train](recordings/depot-verdict.mp4) · [Watch the last three runs](recordings/depot-sql.mp4) · [How SQL works](node-platforms.md#one-package-per-row)

Played all five goals in order with fresh browser progress at seed 7143. Kept the same Intake → SQL → Reply roof, PostgreSQL building and cable. Changed the fitted keys, limit and index on the platform. Each follow-up first ran the preceding winning build.

| Order | What the customer experienced | Change and measured result |
| --- | --- | --- |
| A dozen cones | Sol gets the right three at 85.25 ms against 60 ms. All twelve rows crossed the cable. Limiting that search to three gives her just one fit in 53.75 ms. | Match Tank. The store still checks twelve rows. Sending all four fits works in 57.25 ms. Limiting the matches to three sends #10, #7 and #4 in 53.75 ms. |
| Search rush | Three of five plans each, all late. Increasing the limit to five supplies the right plans but each scan still checks sixty. Elapsed times reach 108.75, 145.75 and 182.75 ms. | Index Tank and keep the limit of five. Each read checks and sends five rows. Sol, Rae and Tao wait 56.25, 57 and 55 ms against 65 ms. |
| Refit the fleet | Bo receives save receipts at 44.5, 60.5, 76.5 and 92.5 ms. Two miss 70 ms. Sol gets the right revisions. | Remove the index. Bo’s last receipt arrives at 59.5 ms. Sol gets the five newest matches in 108.75 ms against 120 ms. |
| Two parts must fit | All four edits meet 100 ms. Sol’s scan takes 108.75 ms against 65 ms. Matching and indexing Tank with a limit of three gives her just two fits. | Fetch five using either single key and its index. Reply keeps #11, #8 and #58 in 53.75 ms. With both keys and a Tank index, checking four and sending three takes 45.75 ms. |
| Back to standard | The two-key limit of three still sends three. Sol now needs five. With just Nozzle, its index and a limit of five, only two fit. Adding Tank returns the right five but checks 20 and takes 68.75 ms against 65 ms. | Keep both keys and the limit of five. Drag Tank onto PostgreSQL. Checking 11 rows delivers the same #12, #55, #49, #43 and #37 in 59.75 ms. All four saves still meet 100 ms. |

On the first order, matching the nozzle too hides wanted plans. Keep Tank, a Tank index and a limit of five across orders four and five. Tap #12 in each tray. At 140.25 ms the same unbanded plan goes from [Wrong nozzle](art/depot-press-red.webp) to [Kept](art/depot-press-green.webp). Sol changed her nozzle. Fitting both keys, a Tank index and a limit of five on the fourth order can solve the fifth without a rebuild.

On the fourth order the five cars reach Node.js in the order #11, #12, #8, #58, #55. The two mismatches occupy 7 ms of the 17.5 ms return train. Take Nozzle from #12 and fit it on SQL. With the limit still at five, PostgreSQL checks eight rows and now returns five compatible plans. Reply skips two because the page is full. The request actually takes longer at 56.75 ms. Set the limit to three to get 45.75 ms. The following order exposes the cost of that smaller page. This makes the two controls worth testing separately.

The first missed promise now stays in the recap. In Refit the fleet, inspect the two late receipts, then tap Sol at the dock to see her successful lookup at 153.75 ms. The indexed save of #12 committed before the deadline. Its receipt reached Bo 6.5 ms late. The slower confirmation matters even though Sol got the right data.

Replayed 180 combinations of fitted keys, limits and indexes across five orders. The new bend toward socket 6 and the old straight route both produced 9, 1, 1, 6 and 1 wins respectively. Two seeds and three physical routes gave identical timings and row decisions across 1,080 runs. Reversing the two keys produces the same saved setting. Renaming and reordering the goals preserved the whole run. Changing the target preserved events and clients. Changing deadlines preserved roof traces, packages and duration. An unrelated book search also exercised a missing optional field, both key orders, empty results and a branch that failed after another row reached Reply.

Played from Rae’s final kit order through the five promises into Six launch crews. Checked keyboard input, touch and mouse drags, Undo, reload, goal carryover and the Customers list. The dial moves beside Fit when zoomed. In portrait, rows sit above WHERE and LIMIT. Use **Results ↓** on a short phone. At [568×320](art/depot-landscape.webp), the press stays beside the tray and the editor scrolls independently. These were automated browser runs. A fresh player still needs to tell us whether they can diagnose a late but complete train unaided.

## Six launch crews

[Try the first assembly](http://localhost:5173/campaign?chapter=launch-crews&goal=1) · [Compare the first two layouts](recordings/crew-records.mp4) · [Watch the last recall at 1×](recordings/launch-crews-roof.mp4)

A two-row roof brings the four working machines close enough to see a plan turn into a rocket. Every customer wants their own saved configuration. Pack processes the records that actually came back on that Call. The same recipe store can embed a component, keep a reference or prepare an engine at publication.

| Question | What happened to the previous build | One repair |
| --- | --- | --- |
| Six rockets | Dispatch got a receipt. All six crews got loose plans. | Replace Turn with Pack. The last rocket arrived in 191.5 of 205 ms. |
| One shared nozzle | Nine rewritten rows delayed Dispatch to 91.25 ms. | Keep the nozzle by key. The last crew waits 227.75 of 240 ms for two rows. |
| Two changes | The tank still forced six writes in total and a 70.25 ms receipt. | Copy tank and nozzle into a shared engine. Its key keeps the save under 60 ms. |
| Repairs first | The second spare took 83.75 ms. | Build engines on save. Two repair crews get finished engines, and six rocket crews get their orders within 260 ms. |
| Rush | Repair 1 got the old tank in 51.25 ms. It reached storage before the rebuild. | Prepare engines on order. The first read now queues behind the write. |
| Three cones recalled | The 121 ms receipt missed 115 ms. Prebuilding alone made that worse at 153.5 ms. | Key the cone too and prebuild engines. Nine visits pass. The last three-row train arrives in 331 of 335 ms. |

**Watch the crew, then the records.** Follow Save to see the individual writes. Follow Crew 6 to see the assembly that finishes its request. After delivery, open the response to compare the component revisions. The selected person stays the same through both views.

- The fastest write can lose. Keying both changed parts on the third job saves in 42.25 ms. Each pickup reads three records. The last two crews wait 269 and 311 ms against a 240 ms promise. Sharing the engine takes 56.25 ms to save and the last crew waits 227.75 ms.
- In New tanks only, Repair 1 reads at 20.5–34.5 ms. The replacement commits at 53.5 ms. Delivery at 57.25 ms still carries the earlier snapshot. This is an on-time, incorrect response. Preparing on order lets the write go first.
- Two final layouts meet every promise. The engine and cone keys with preparation on save give Dispatch, Repair 2 and Crew 6 turnaround times of 107.25, 67.25 and 331 ms. Also keying the nozzle gives 114, 69.5 and 333.25 ms. Both win.

The repeat pass checked all 192 layouts plus six direct starts, including selection at assembly and delivery for 1,584 tickets. We did not enumerate arbitrary rewiring.

Tried the 32 storage layouts on each of six workloads at seed 7143. The number of qualifying layouts with the straight Pack route was 5, 1, 1, 2, 1 and 2. The last shift also works with a separate nozzle record. Rebinding the 192 trials in reverse order under other titles and identifiers preserved the measurements. A 1 ms deadline changed the verdict without changing contacts, transactions or packet times.

Browser carry, Undo and earlier failures were checked on desktop and phone. A reviewer missed the fact that an engine already includes both parts. The handoff now names both slots. Tickets identify repairs separately. The last shift used to repeat the press toggle, so the cone recall now tests the entire layout. The press and belts were checked against the assembled 3D model in 512 combinations. After resizing at display ratios 1, 1.25, 2 and 2.625, sampled edges in the deck and sky shared one phase per axis. All eight sockets still hit their intended centers.

## The museum’s launch tickets

[Play](http://localhost:5173/campaign?chapter=museum-tickets&goal=1) · [Traffic and routes](scripts/museum-tickets.md)

Six cold origin reads met the latency target but exhausted the allowance. A shelf Call with a direct hit return and an origin fallback reduced six reads to one. Then the previous build served two stale copies. Purging alone still missed Bo. He sent his scan at 194 ms and got a cache hit at 206.25. The save committed at 212 and the purge landed at 217. His fins arrived at 218.25. Sending loaded saves directly to PostgreSQL let the purge land at 206.25, before his new lookup at 208.25. All five visitors got the right parts.

Per-edition addresses preserved the old exhibit. The last two tours each needed three origin reads. Least recently used eviction kept the fins for Sol, and oldest arrival eviction kept the nozzle for Bo. The wrong choice cost a fourth read in each tour. [Watch the comparison](recordings/museum-cache.mp4). Count the marks on the tickets. The fourth one appears when the read completes at 479 ms. Sol still gets her fins at 495, within her 80 ms allowance.

Two different roof orientations passed. Carried the first solution through all five goals with browser controls and reloaded the last one. A review of the failure view caught a later successful scan hiding the stale one. The finished roof now brings the failed ticket back into view.

## Launch replays and The review room

[Launch replays](scripts/launch-replays.md) · [The review room](scripts/review-room.md)

A queue receipt and a finished film have separate clocks. Sending everything to the same queue got all eight receipts but the last preview took 16,042 ms. A Filter and a priority Call put all four previews within 5 seconds. Two slots met opening night. A public outage made private archive routing matter. A third slot met the last archive window. Buying three slots on one encoder and wiring its private output also worked. Removing Reply left eight jobs processed and zero confirmations. **Follow workers** keeps the current instant during play. From a failed finish it replays the missed pickup or upload. Use **Service floor** to inspect the final state without rewinding.

[Watch the queue and private cable](recordings/launch-film.mp4). With one slot, Preview #2 gets its receipt at 53.5 ms and finishes at 6,031.75. Sorting previews into the priority Call delays that receipt to 65.75 and moves completion to 2,027.75. A dispatch receipt measures acceptance. The visible reel, busy slot and stored master answer three different questions about the remaining work.

In Junior, sorting alone reached 83.3% on time. Reserving a slot for the previews met the first promise. Lending idle capacity raised the late rush from 47.2% to 100%. Moving the rush earlier dropped that to 58.3% and justified the extra slot. Returning the rental left 88.9% until lending worked in both directions. A second route matched Final and reversed the exits. Both installations were cleared with actual desktop and touch controls, including carry and reload. An independent playthrough called out the risk of mistaking a green ticket for a completed render. The ticket strip now says what it confirms.

Follow [Mina’s cone](art/review-room.webp) through [all four staffing decisions](recordings/review-room.mp4). The opening ticket arrives in 25.25 ms and the print takes 4,538 ms. Removing Reply lets the worker print while Mina reports a missing ticket. An independent playthrough reserved two slots for finals and put cones on the normal lane. That approach also cleared all four goals. Across 2,592 sampled installations on the two boards, changing names, order and grading thresholds preserved the operational journal.

## The launch uplink

[Play](http://localhost:5173/campaign?chapter=launch-uplink&goal=1) · [Follow the burst](scripts/launch-uplink.md)

See the [current four-goal playthrough](#the-launch-uplink--did-a-larger-buffer-help-crew-4) for measured queues, changes to the program and wrong editions. The [earlier recording](recordings/uplink-crews.mp4) shows the former split views and smaller grid.

## Two launch sites

[Play](http://localhost:5173/campaign?chapter=two-launch-sites&goal=1) · [Ticket contracts](scripts/two-launch-sites.md)

The same write took 66.5 ms with a local receipt and 157.5 ms with remote confirmation. Either policy alone served only one of the two mixed promises. Sorting the cone and fins stamps let Kai wait for a second copy while Iris kept working. The next run lost an edit confirmation during a fiber cut. Refusing the isolated edit preserved its original. Promotion alone started at 265 ms, before the previous lease expired at 320 ms. Waiting for expiry preserved a single writer and the crew read the new cone back.

Cleared all four with carry on desktop and phone. An independent reviewer found that a refused edit looked like a dropped packet, and the footer highlighted the last successful visit. Refusals now travel back over the Miss belt to Reply. A broken return route leaves the refusal undelivered. A receipt sent before the promised second copy is marked incomplete.

The December 17 replay pass carried one installation from The review room through these goals and onward into The fifth disk. The [recording](recordings/two-launch-sites.mp4) shows the two policies, the return path for a refused edit and a dangerous handoff that satisfied all four visitors.

- Both mirror layouts worked. Matching Fins to Local or Cone to Both sites preserved the same promises. A direct Local path with three extra Filter strokes also qualified during the cut. Its receipt arrived just 1 ms after apply. Adding 1 ms of lag put the receipt first in the event queue at the same timestamp. The flight crew correctly rejected it.
- Shifting the cut to 0–45 ms used to give credit for refusing Kai while accepting Paz. The shared grader now checks the recipient and deadline. A refusal at 34.5 ms met a 34.5 ms deadline and missed 34.49. A separate stock ledger exercised the same policy and handoff.
- Repeated 576 sampled installations with 1,584 visits. Corrected 40 misleading slips and 20 overstated scores on losing builds. The shipped workloads kept all prior wins, losses and machine timings. Renaming, reversing and changing only the targets preserved measured work.

## The fifth disk and the Pod deck

- **[The fifth disk](scripts/fifth-disk.md).** Of 256 marker arrangements, 127 met the movement target and 25 also balanced all five disks. Rae’s read exposed a missed edit. Sol’s later read exposed a different problem when the new disk served several busy ranges. [Compare both receipts](#the-fifth-disk--who-waited-for-a-read).
- **[Assembly shift](scripts/assembly-shift.md).** Rae's worker started at 1,004 ms in both runs. Four slots cut the delivery time from 11,004 to 6,004 ms. That worker shipped only two of ten on the next shift. Ten one-slot workers handled all ten, then missed Rae's tighter promise by 4,904 ms. Two four-slot workers met both departure targets but shipped just three kits in the late convoy. With four two-slot workers, Bo missed by 152 ms. Five shipped all five. [Watch the handoffs](recordings/assembly-shift.mp4) or [compare all 25 settings per goal](scripts/assembly-shift.md#why-keep-these-four-goals).
- **[Launch control](scripts/junior-scenarios.md#launch-control-on-one-platform).** Read 40 was refused after 4 ms. The next request succeeded after 195.88 ms. Adding a second Pod got read 40 back in 19.36 ms. Placement alone still left 69.13% on time during a power cut. A warm H2 raised that to 100% with Spread or 99.90% with three packed Pods. The zone failure then forced a separate decision about power. **First miss** shows why the cheaper 4–16 s rental lost two reads and passed at 99.93% for 3.32 credits. Across two peaks, on-demand H2 and two to four Pods served 97.23% for 6.98 credits. The same installation fell to 81.02% with the outage. Four base Pods and H2 from 1–26 s recovered 100% for 5.52 credits. [Earlier recording with the separate Pod deck](recordings/launch-control.mp4).
- **[Recovery line](scripts/recovery-line.md#carry-playtest).** One slot served the first sixteen readers but refused the rescue team's save at 7,004 ms. The last pilot came back empty. With two slots the same save queued, committed at 7,184 ms and reached the pilot as a kit at 10,041.33 ms. Starting H2 at 2 or 3 s kept all 17 pickups within budget. A 4 s start worked in the earlier shift and lost the entire rush here.
- **[Launch screenings](scripts/overnight-farm.md).** A [Spot worker](recordings/launch-screenings.mp4) lost 3,996 ms of work just before finishing. Three parallel Pods delivered 3/6. On owned hardware, either two or three finished all six. The carried build delivered 8/10 when kits arrived. With five slots and scheduled exports, reader sidecars left a single free slot. The system refused 376 of 3,400 requests and logged all 3,024 replies it sent. A shared logger covered all 3,400. The next pair of orders left the last export four milliseconds short at close. A resident worker finished it at 18,008 ms. The later interruption let Spot meet the same promises at 6.56 credits. Verified the handoff to Mission relay on desktop and phone.

The host view shows reservations at the cursor. A Pod that needs four slots must fit all four on one host. The time link in a failed run jumps to the problem while the power is still out, even if the host is ready at closing.

## Launch archive and Mission relay

The [earlier Launch archive recording](recordings/launch-archive.mp4) predates the [single platform](#launch-archive--what-does-a-receipt-buy). An inline build delayed blueprint reads to 240 ms at p95. Patching Build to RabbitMQ left eight accepted orders waiting for a worker. Two worker slots brought seven to storage. One receipt arrived at 17,774 ms for a kit stored at 18,064 ms. Orders tracks all offered builds and sampled reads. The two-slot installation missed ten packages on the second shift. Four slots left two unfinished with the same 51 ms p95 receipt. In the final shift, [Model 982](art/archive-close.webp) stayed selected across the repair. The six-slot package p99 measured 227 ms over all 5,382 successful downloads.

The six-goal carry run passed on desktop and phone at seed 7143. In [The launch count](scripts/launch-archive.md#the-launch-count), direct increments ran into row locks and 38.3% of requests failed. Kafka alone logged 2,878 stamps with 2,877 replies home and zero batches counted. Adding ClickHouse counted 2,774 across 23 batches. At close, 104 were pending and the oldest had waited 884.96 ms. The longest confirmation took 1.01 s. Both were within the ten-second promise. The shared measurement checks confirmed delays and the oldest outstanding entry in every log before rounding for display. Keeping that installation through the power cuts produced 17.2% failures. A second app, replica and copies at both sites reduced that to 3%. The final FFmpeg change cleared nine unfinished builds.

[Mission relay](scripts/mission-relay.md) ran on desktop and touch layouts with the same three optional circuits. Each column becomes a neighboring pair on a narrow screen.

| Shift | Observed failure | One passing change |
| --- | --- | --- |
| An old address | [A cached West address](recordings/mission-address.mp4) outlived the public path. At 6 s, 83.24% arrived in time | A fresh lookup served 99.90% |
| One surviving entrance | One Pod on each side served 67.61% | Expanding East alone gave 95.53%. Two on both sides gave 99.88% |
| The signed edition | Both callers bypassed Editions and 0% qualified. Connecting East alone and a 120 ms circuit each gave 81.48% for different reasons | Connect West to the WAN and the WAN to Editions. A 40 ms crossing each way and two Editions Pods gave 97.68% |
| The last revision | The same installation gave 26.59% at 200 reads/s | Two West, three East and three Editions Pods gave 97.70% for 10.99 credits. Matching East in West produced the same service for 11.79 credits |

**Second route, December 17.** We replayed all four goals on desktop and touch. [Following one address](scripts/mission-relay.md#follow-a-cached-address) explained why 175 reads never reached an entrance. A further read was already in transit when the cable failed. Taking the lifetime to zero removed the 175. Increasing East alone in the second shift delivered 2,436/2,550. We kept one West Pod and added two Editions Pods for the third shift. East alone and the slow WAN each gave 3,300/4,050 copies within 200 ms. The 40 ms WAN with both callers connected gave 3,957/4,050.

The next wave cut that cheaper build to 28.19%. Adding one Pod each to East and Editions gave 83.43%. A second West Pod lifted it to 97.70%. With the exact same slots and three cables, a three-second TTL still delivered 5,176/5,400 in time for 10.14 credits. The zero-second build delivered 100 more for 0.85 extra credits. Both qualified and opened Control room.

A crossing is a cost and a clue. The quota for sending traffic over the WAN was removed. The edition check and the deadline decide whether a reader was served.

## Control room and Flight computer

[Control room](scripts/agent-platform.md) starts at 9,000 tokens. Local fin work, parallel checks and a second main slot still spent 6,600. Adding shared context brought that to 4,800. The next crew waited 1,472 ms for its tracking ID. Replying at the first byte instead gave 36 unknown-ID reads with 250 ms polling. A receipt after enqueue gave a 110 ms worst POST and 117 reads. Polling every 100 ms cost 153 reads. At 500 ms a crew learned the result 432 ms after it was saved.

Under the provider limit the old build took 1,558 ms for support. A second CPU and a staffed express queue brought that to 418 ms. Adding another main slot then caused 15 provider retries. A crash after acknowledgement at pickup lost two jobs. Retaining unconfirmed work and allowing redelivery recovered them but repeated five checks. Keeping the stamps in PostgreSQL avoided all five repeats.

**Following the same crew.** Replayed all four goals, with physical placement of the Node.js worker and the Redis cable, on desktop and phone. The first-byte experiment issued ID 1 at 8 ms, read an empty shelf at 30, returned 404 at 38 and registered at 74. The first successful GET returned at 422. In the next shift, five of the 15 provider refusals belonged to capsule 3. The new jump starts at 130, before its save at 1,232. At pickup confirmation, three attempts still lost two jobs. Late confirmation with retries and RAM finished 15/15 at 7,800 tokens. SQL saved 1,000 tokens and passed. The same tracked review’s SQL save at 2,174 preceded its completed GET at 2,382. On a touch screen, Undo returned the tracked job to two lost RAM checks at exactly 656. After reapplying SQL and reloading, 15/15 still passed. Continued into Flight computer.

The shared worker now loses volatile progress at the instant of the crash. Checks completed during the delay survive. A held publication resumes once, after its inputs are available. Across 448 synthetic single and mixed workloads, each job completed once and no dependent work started before its inputs. Changing labels, goal order and thresholds left events and measured results unchanged. Eight synthetic runs gave identical outcomes with and without observation. One lookup read Running at 418, the result was saved at 422, and the caller received Running at 426. Only the next GET delivered Completed at 756. The observations and [recording](recordings/job-tracking.mp4) use the same clock as grading.

[Flight computer](scripts/llm-serving.md) · [Watch the queue, GPU and receiver](recordings/flight-stream.mp4). A short cone chat and a long tank report compete for the same slot. Chat 8 reaches RabbitMQ A at 3,469 ms, waits 1,955 ms and reaches GPU A at 5,428. Its crew receives the first token at 5,524 and the last at 5,800. A second slot cuts the wait to 498 ms. The same crew hears back in 741 ms. The slowest chat now takes 765 ms.

| Shift | What happened on the inherited build | Passing alternative |
| --- | --- | --- |
| A word from the pad | One slot gives 2,103 ms chat first-token p95 and 2,379 ms completion p95. One dedicated slot per queue gives 710 and 1,556. The latter misses the 1,400 ms limit. | Two slots on A give 765 and 1,156 for the same $18/hr as the split. |
| A slot goes dark | One of those two slots fails. Eight of twelve finish. Chat p95 is 7,799 ms. A third slot finishes all twelve but chat still takes 1,710 ms. | A takes tanks with three paid slots. B takes cones with one. All twelve finish, chat takes 710 ms and completion takes 3,160 ms. |
| Rehearsal budget | The slot is back. The $28/hr split exceeds $23/hr. | Two on A and one on B give 438 ms chat p95. Three shared on A give 513. Both meet the same lease and finish at 1,716 ms p95. |
| A wave every second | The cheaper split finishes 10/12. Four on A and two on B finish all twelve but miss the 1,800 ms completion target at 2,280. | Close A’s intake, open B to both shapes and wire B to A. Three on A and two on B pass at $33/hr with 713 ms chat and 1,725 ms completion. Four plus two with A taking cones first and B taking tanks also passes at 513 and 1,716. |

A missing tank route and an unstaffed B queue each give 9/12 on the first shift. The first failure stops at Node.js at 144 ms. The second leaves the job on RabbitMQ B at 148 ms. Inspect the same ticket after changing the filter or renting a slot.

Replayed the four shifts into Fleet contract on desktop and phone. At each of two seeds, all 1,536 installations retained their previous win or loss. The shifts have 13, 6, 19 and 4 passing settings respectively. Renaming boards, changing goal numbers and varying only thresholds left measured work unchanged across 53 comparisons per seed. A separate library workload sent its third token and released its slot at 168 ms. The next pickup started then. The first reader received the last token at 172 ms. Also checked 25 closing boundaries and 12 unchanged search profiles.

## Fleet contract

[The fleet plan](scripts/fleet-contract.md) carries one set of purchases, bookings and limits through four forecasts. Starting capacity early reduced the longest shortage in the day 91 wave from seven hours to one. Hardware has an upfront limit in the first three budgets, so buying the whole fleet at the outset has a visible cost. With six owned hosts the rapid forecast left a 192-hour shortage under a rental limit of ten. Raising the rental ceiling to twelve kept service available. A year with seven purchased hosts and four covered for 180 days cost 12,439.42 credits. Automatic renewal raised the bill to 17,059.42 including 2,800 owed beyond the term.

### Replaying one order

[Service floor recording](recordings/fleet-peak.mp4) · [Day 91, hour 7](art/fleet-starting.webp) · [Day 130](art/fleet-outage.webp)

| Question | Carried or incomplete plan | Measured alternative |
| --- | --- | --- |
| Will the peak fit? | Starter 99.68%. Four warm, twelve extra and four hours early reach 99.78%, below 99.8%. | Six hours early reaches 99.82%. At hour 2 the same crew gets 16 of 16 instead of 9. |
| Can we cut the bill? | The previous win costs 12,285 cr against 8,500. | Buy four, cover four for 180 days. The bill falls to 7,682. The day 130 outage still costs seven hours of partial service. |
| Can one build cover three forecasts? | That installation averages 8,045.67 cr against 7,750. Capping rentals at ten with six bought can strand two Rapid orders per hour. | With four bought and four covered, drop warm and peak bookings. The mean falls to 7,683.67. In a separate capped run, raising the limit from ten to twelve gives Rapid 18/18 at hour 8. |
| How much will the renewal cost? | Seven bought, four covered and automatic renewal cost 17,059.42 cr including 2,800 owed. | With renewal off the same service costs 12,439.42. Nine bought without coverage also qualify at 11,196.58. |

The shared portfolio measures available hosts, occupied slots, Pod startup, the shortage streak and every charge. The calendar journal retains a shipment when demand, service or capacity changes. The replay uses that measurement for the selected hour. Wave totals and the longest continuous gap are different when a shortage crosses a wave boundary.

Compared 205,320 hourly closes across 42 forecasts with the portfolio, including a synthetic herbarium contract with identically named forecasts and a 73-hour shortage. Checked 70 previous grade and ledger profiles. Reassigning the goal number, renaming the board or changing only the service limit left the measured work intact. The replay selects forecasts by index. Every forecast still contributes to the original contract checks.

## Earlier rocket workshop balance review

The [December 2026 Campaign playtest](playtests/campaign-balance/README.md) follows 28 goals across 12 chapters, with paused floor comparisons and a replay script. It covers how worker width, power, launch timing, data access and delivery change the next decision. In a simulator replay with the regional outage moved to the other side, 24 of 35 winning configurations still passed.

## Junior and Senior construction review

The regression study built seven Junior boards from Public fiber using the inspector defaults. Growing pains exercised the running cluster during live migration. A second set of tests built each Senior cluster once and reused it through every goal. The preceding design misses the next set of promises in each of the seven infrastructure trials.

| Campaign | Experiment and measured consequence |
| --- | --- |
| Upload intake | With a working status store and 500 ms polling, one worker completed five of eight previews by the deadline. A second slot cleared the batch. |
| Lost acknowledgement | Carry commit acknowledgements and receipts into shard recovery. Immediate retries can exhaust the delivery limit before the shard returns. |
| Auction Night | Compare replies at the closing bell against the saved winner. A read path must limit database reads without serving stale prices. |
| The second rush and The hosting bill | A working path on the original fleet misses the first promotion or exceeds the payroll budget. One payroll policy costs 1,994.43 cr over 90 days including services. |
| Live sports | With one plan for both forecasts, the reference path peaks at 16 queued host-hours. The overtime forecast costs 1,463 cr. Removing the queue loses work during encoder pauses. |
| Rendering platform | During the two-studio wave, three paused hours leave 36 host-hours waiting. The reference plan publishes 99.68% on time. |
| Release day | The initial deployment can roll safely but cannot expose only the intended share of trial visitors to v2. |
| The second region | Public failover alone cannot deliver the edition across a private link. |
| The overnight render farm | Keeping the masters on schedule leaves additional export and logging demand to place. |

Browser spot checks covered Upload intake, Release day and Live sports at desktop and phone widths. The full solution runs use the simulation and inspector APIs.

## Earlier architecture puzzle review

The [44-scenario review](puzzle-review.md) links each script to the decision it exercises. Twenty scenarios form nine numbered series. IDs, difficulty order and progress keys are unchanged.

- The marketplace now lets players route account history separately from choosing a database key and ordering. The PostgreSQL product layout with Cassandra and Neo4j passed at $32/hr. An event key failed the same workload. A user-keyed DynamoDB layout also passed. Moving products to MongoDB required shifting work back to PostgreSQL to keep the lease within budget.
- Auction Night grouped by bidder fails because one bidder can act on several lots while other bidders act on the same lot. Grouping by auction ID used 23 checks in the first goal. Keeping the grouping while omitting the closing predicate failed the second.
- Index updates now tries a longer Kafka history before asking players to recover a missed position. Retention alone left the index behind. Replaying from a saved position recovered the change.
- Browser coverage included all 72 standard workshop goals with prepared installations and the graded demand. The restart experiment needed its graded variant and cache eviction needed a longer navigation wait. Both passed on retry. At 390 and 1250 px the two desks showed all cards without horizontal title overflow. The marketplace and the opening goals of Auction Night and Index updates passed after editing through the inspector and reloading at both widths.
- The first server, two live runs, eight infrastructure goals and five calendar goals opened at both widths. These were layout checks. The automated simulation suites cover the underlying mechanics. This pass did not manually play every wiring gesture, hint or live deadline.

## Campaign balance

The current desk has five New Grad Campaigns and ten Junior Campaigns, including two calendars. These 26 goals exclude hidden chapters, Tutorials and standalone fixtures. The sections below this review describe earlier builds.

The sequential test exercises the 13 wired Campaigns with seeds 7143 and 4919. It checks the starter or previous design against the new promise, respects separate boards and replays a successful design. The calendar tests cover planning. Both planning examples below also repeated on both seeds. Timing refers to simulated time. Costs and deadlines are scenario assumptions.

| New Grad route | Experiment and decision |
| --- | --- |
| blog | A single app missed the deadline even with the reference cache. Keep capacity and freshness choices, then compare eviction on the small working set. FIFO lost featured hits. Restrict construction to the web path. |
| byline | Start from the imported archive. Referencing Ada alone left author pages scanning over 100 records per reply. Indexing alone left eight stale articles. Together the changes met both deadlines. |
| night | Route feed and search, limit sales permissions, then admit redirects. Both four and six per second worked. Four served 40 timely redirects and 20 articles. The final board now independently reruns eight routing and eleven permission checks. |
| premiere | Two slots on one encoder or two single-slot encoders can make opening. With one output slot only one four-second HD job can finish by six seconds. Two slots and private storage delivered both films for $19/hr. The third upload never entered. |
| seats | Retain the three independent safeguards. Changing any of commit timing, reservation identity or expiry on the passing board broke correctness. Narrow the equipment to the transaction path. |

| Junior route | Experiment and decision |
| --- | --- |
| upload-intake | Keep the quick buffered opening. The later workload adds persistent status, polling and interrupted uploads. A 100 ms poll missed the dashboard goal. Both 250 and 500 ms could work there. |
| receipts | Handoff lost work and late acknowledgement alone repeated an effect. Keep the retry alternatives. Six immediate attempts took more work than three paced attempts. Keep the producer available for the second board. |
| indexes | Resume at the saved offset to recover the driver. On the longer outage both guide events expired with eight seconds of history. Twenty seconds recovered both, with one write only after suppressing repeated versions. |
| auction-night | Retain the rush constraint at closing. Independent handlers used 28 checks against 24 allowed. One queue answered only 34.48% correctly in time. Per-lot queues with the commit deadline reached 100% within budget. |
| growing-pains | Retain live routing, transfer pressure and cutover decisions. The virtual-node run moved 216 records with 99.85% on time and no wrong redirects or lost edits. Missing the deadline returned the starter. |
| viral-link | Keep both opening wins. Four buckets and faster storage each solved the first bottleneck. Neither carried the hot code alone. Expanded disks also exceeded the later budget. |
| marketplace | Keep the five linked choices. Book-only columns failed. Multiple product layouts can fit the query mix. The reference layout met 100% of requests in time for $32/hr. |
| celebrity | Read-time assembly worked overnight but served only 25% of the morning visits in time. Stopping delivery alone left IDs missing. Local deliveries finished in 330 ms against a 500 ms deadline without worker tuning. |
| second-rush | Limit the planner to six capacity and timing controls. Scheduling five extra hosts seven hours early and keeping them through the lull cost 520.67 credits. A six-day schedule with immediate idle release cost 480.67. Early release after the shorter schedule missed service. |
| hosting-bill | Limit the planner to six capacity and contract controls. Three covered equivalents for 90 days cost 2,040 credits at the starting idle delay. Immediate release reduced this to 1,960 against a 2,000 credit cap. |

Chromium exercised all 23 static wired goals at 1,250 and 390 px through the story and result UI with prepared saved installations. Both calendar Campaigns used the policy controls through the recap at both widths. Growing pains completed on desktop with pause, reload and an injected browser-only shortcut for the new cable. The narrow run missed the deadline and showed rollback. The original checkout and player storage stayed separate. These runs did not manually drag every cable, exercise every optional hint, or reproduce every historical save. Progress, recovery and walkthrough tests supplement the browser checks.

## Tiny Orbit playthrough

Browser checks covered desktop (1,250 px) and narrow (390 px) layouts. The test used a temporary keyboard shortcut for cable completion and removed it afterward. Drag hit testing remains a manual check.

| Scenario | Observed result |
| --- | --- |
| The unexpected query | The original DynamoDB lookup fetched 100 trailers. PostgreSQL intersected two lists and fetched 10. A combined index passed the busier second goal. |
| Sharding | One server completed 21.74% of publishes on time. After installing and connecting three additional servers, all three request types reached 100%. |
| The hash ring | Adding a single token moved 89 records with a spread of 141. Virtual nodes moved 188 with a spread of 53. The Tutorial stopped after the snapshot with one pending edit. Catch-up, verification and cutover passed. |
| Growing pains | Restored a paused copy after reload. The successful run moved 216 links, switched before the 18 s rush and served 99.85% on time with zero lost updates or wrong redirects. A late switch failed even though all records arrived. |

## Database models and access patterns

The publishing workshops now use PostgreSQL for both shared and copied names. Earlier reports below describe retired controls. See [SQL and NoSQL](sql-vs-nosql.md) for the assumptions behind the new measurements.

Chromium at 1250 px and 390 px checked the opening, starter measurement, settings, successful measurement and recap for each goal in The expanding catalog, Activity history, People you may know and The marketplace. The same checks covered the archive import, the byline correction and the first redirect. At 1250 px the newsletter run followed the join question through copying the byline. At both widths, Short links started on PostgreSQL, moved to DynamoDB for the print deadline and returned to PostgreSQL for immediate dashboard visibility. The old split-links bookmark opened Sharding. The festival rush passed on four PostgreSQL shards. Both goals of The viral link passed with four creator buckets and then a half-second Redis lifetime.

Storage regression checks cover matched JSONB and MongoDB outcomes, duplicate and cyclic paths, time buckets, typed fields, interrupted checkout, migration and two passing Marketplace layouts. These use a fixed sample workload. The browser checks did not exhaust alternate designs, every review dialog or every saved-board variation.

## Database scaling expansion

At this earlier stage the [curriculum](curriculum.md) included 16 New Grad scenarios with 31 goals, including the first server. The following six additions span two difficulties. Older sections describe the builds tested at the time.

The sequential test starts with one board per scenario, measures the previous design, changes exposed controls and wiring, and checks each passing design on seeds 7143 and 4919. The regular campaign tests cover load, resume and replay after edits. Chromium checked the new Workshop openings and measured preconfigured boards at 1250 px. Review lesson ran at 390 px. A separate run played The morning edition from the starter through both measurements, retries, cabling, routing and the closing recap. Other scenarios used automated checks for the configuration steps. After the initial browser run The viral link gained a timed destination edit.

| Scenario | Observation from the simulation on seed 7143 |
| --- | --- |
| The morning edition | The primary alone served 9.38% in time. The replica brought this to 100%. Sending Rae to the primary fixed her verification while 113 public reads were stale. |
| Short links | DynamoDB confirmed 100% of publishes within 60 ms. PostgreSQL made 100% visible at confirmation. |
| Sharding | The four-shard PostgreSQL design met the festival targets at $18/hr. |
| The reading list | On the quiet workload, assembling each list took eight lookups and zero background writes. The longest visit took 98 ms. |
| Breaking news | Confirmation after a remote update took 354 ms. One isolated edit was declined. Recovery took 600 ms with no lost confirmations. |
| The viral link | Four buckets and a half-second cache lifetime kept 98.125% of redirects correct and on time. 96 stale redirects still counted against that percentage. |
| The celebrity problem | Desktop guided and narrow independent runs passed both goals. Preparing local posts and querying Kit cost 32 writes and 96 database lookups, with a 178 ms maximum. Redis with invalidation used 64 lookups, 188 ms on cold bursts and 108 ms on warm bursts. Leaving old copies hid the landing. Confirmed direct entry with a migrated save and restart from the first goal. |

## New Grad story and recap review

The review covered all 13 scenarios and 24 goals. Chromium opened the first-server introduction at both widths. For the 23 workshop goals, it advanced the opening pages at 1250 px and Review lesson at 390 px using keyboard navigation. The checks covered text overflow, exposed highlight markup and the transition to the board. Catalog launch passed on a second desk visit after allowing time for the page to load. The publishing Tutorial also ran through both measurements and retries to completion. The other entries describe a script and browser review, not fresh end-to-end wins.

The [story window](../../app/src/lib/campaign/StoryWindow.svelte) now presents introductory prose before the worked example. This puts the scheduling rule before the Dispatch desk timeline and the slot definition before Premiere Night’s encoding table. Optional details stay available after the example.

| Scenario and route | What the player should be able to explain |
| --- | --- |
| Your first web server · `/tutorial` | Follow story 42 from Rae’s corrected time to a family’s request. A quick reply alone cannot verify the correction. |
| Catalog launch · `catalog` | Follow Maya’s price query and compare a growing queue with too many lookups running together. |
| Guestbook · `guestbook` | Locate Jo’s note on a second machine or in the app’s own file. Check both the save and the readback. |
| The publishing platform · `blog-data` | Explain why the import favors writes and why the newsletter reverses the decision. Distinguish a list of stories from a single article’s byline. |
| Festival poster · `edge-cdn` | A trip saved benefits both fans and the origin. The gallery changes the requirement from correcting a link to preserving two editions. |
| Dispatch desk · `dispatch` | Scanning can finish while labels wait. Follow Lina through the broker and explain what happens to the second truck. |
| Order fulfillment · `fulfillment` | Separate the two jobs per order, then follow independent address changes and the dispatcher’s checklist across a restart. |
| Public market · `public-market` | Locate the gateway and the bypass. Explain why the same address can require different decisions for Ada and Bo. |
| The viral blog · `blog` | Locate Redis beside the app and trace a missing or stale copy. Switch to the eviction question once the guide is corrected. |
| The byline correction · `byline` | Count the new article among the 73 copies. Compare the edit confirmation with the name an old article displays. |
| The night shift · `night` | Follow Jo’s search to an endpoint, distinguish routing from account permissions and check both stages of a newsletter visit. |
| Premiere Night · `premiere` | Separate conversion from delivery. Trace an accepted film and a failed upload. The private route is a scenario assumption. The [S3 example](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html) uses a bucket and object key. |
| Last seat · `seats` | Follow the initial race, the abandoned checkout and the later hold. Explain why knowing the seat alone cannot establish who can pay. |

Workshop slugs use `/workshops/new-grad/`. The [curriculum](curriculum.md) gives the teaching order and prerequisite decisions.

## New Grad publishing scenarios

[The publishing platform and The byline correction](sql-vs-nosql.md) now cover the former hidden Blog data workloads. The New Grad desk has eight Tutorials including the first server and five Campaigns. The counts in older playtests below describe their original builds.

In Chromium the guided import failed with index upkeep and passed without it. Goal 2 began with a scan. Adding the index brought timely correct articles from 6.63% to 38.55%. Switching Node.js to referenced documents produced the same 38.55%. Embedded names passed. The 390 px run included a wrong answer and a retry on the shared byline question, then reached Worth knowing.

In the Campaign the background update left stale articles. Waiting for every copy missed the editor’s deadline. The optional walkthrough handed back control and a referenced document passed. A separate 390 px run skipped the walkthrough and reached the recap. Automated walkthrough checks also cover switching to PostgreSQL.

## Scenario menu audit

The live desk listed 29 scenarios with 59 goals. The browser check compared Build options across 46 wired goals and the planner fields and dropdowns across 12 calendar goals. Your first web server has one introduction and no goal transition. Calendar day limits follow each forecast’s length. The set of policy fields stayed the same.

The inspector checks compare editable fields, values, choices and connection rules across goals, including serialized reference designs. The same board must expose the same controls. Order fulfillment, Lost acknowledgement and On call intentionally supply separate boards. The current scenario rule supersedes earlier proposals for menus keyed by workload below.

The one additional discrepancy was in `/workshops/junior/receipts`. Goal 2 offered a direct Node.js connection to Celery even though the worker consumes RabbitMQ deliveries in both goals. The [connection rule](../../app/src/lib/campaign/job-network.ts) now applies to the entire scenario. In the browser, Goal 1 settled six writes with zero duplicates and one quarantined job. Goal 2 retained the two-second retry delay on reload and passed. Other scenarios received menu and automated checks without a full manual completion run.

## New Grad and Junior story review

The Scenarios desk lists 11 New Grad and 13 Junior scenarios (47 goals including the first server). The review covered the desktop openings and narrow lesson pages. The first server uses its own introduction and was played through to the recap on desktop. The planner runs reached all five goal targets and all four final recaps. In the Junior walkthroughs, replying on the first byte produced four unknown job IDs. Resuming from the saved offset recovered driver version 2. One shared bid queue reduced timely replies from 100% to 29.63%. Review lesson reopened after the upload and auction handoffs on a 390 px screen.

The workshop comparisons below use the simulation tests and saved outcomes at seeds 7143 and 4919. Browser coverage of story pages does not establish that every wiring sequence was played to completion.

| Scenario | Decision to check on the board |
| --- | --- |
| Your first web server · `/tutorial` | Follow Rae’s story ID from a saved correction to a new read. Distinguish the returned version from the time it took. |
| Catalog launch · `/workshops/new-grad/catalog` | Find where lookups wait, then compare adding capacity with [pooling connections](https://www.pgbouncer.org/features.html) during the flash sale. |
| Guestbook · `/workshops/new-grad/guestbook` | Compare the same note and readback across a separate database and an [embedded file](https://sqlite.org/whentouse.html). A room can have several notes. |
| Festival poster · `/workshops/new-grad/edge-cdn` | Purge the printed link, then follow old and new [cache keys](https://developers.cloudflare.com/cache/how-to/cache-keys/) to different original files. |
| Dispatch desk · `/workshops/new-grad/dispatch` | Trace the class on a parcel message. Compare time from each scan with the parcel’s deadline. |
| Order fulfillment · `/workshops/new-grad/fulfillment` | A [chain](https://docs.celeryq.dev/en/stable/userguide/canvas.html) requires success. An order ID groups related jobs. A durable checklist survives a restart. |
| Public market · `/workshops/new-grad/public-market` | Protect every entrance, then compare the owner when an edit arrives with the owner [when it saves](https://www.postgresql.org/docs/current/transaction-iso.html). |
| The viral blog · `/workshops/new-grad/blog` | Compare article:42 before and after the platform correction. Use the same five reads for both [eviction policies](https://redis.io/docs/latest/develop/reference/eviction/). |
| The night shift · `/workshops/new-grad/night` | Follow a ferry search, a report job and a newsletter reader through routing, permissions and [rate limiting](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html). |
| Premiere Night · `/workshops/new-grad/premiere` | Check which previews are ready at opening, then which accepted upload reaches its storage key through an outage. |
| Last seat · `/workshops/new-grad/seats` | Separate reassignment of A1 from the B7 expiry boundary. Check both hold identity and time at commit. |
| App outages · `/workshops/junior/app-outages` | Test the loss of each app and measure surviving capacity after the sale starts. |
| Size the request path · `/workshops/junior/request-path` | Follow an image across the link and calibration queue. Compare dropped and late images with the cost of extra capacity. |
| Shared render farm · `/workshops/junior/render-farm` | Compare reserving workers with lending idle slots. Check who occupies the worker when the next preview arrives. |
| Upload intake · `/workshops/junior/upload-intake` | Test an early ID against the first [status lookup](https://learn.microsoft.com/en-us/azure/architecture/patterns/asynchronous-request-reply), then compare polling load and interrupted transfers. |
| Lost acknowledgement · `/workshops/junior/receipts` | A [queue acknowledgement](https://www.rabbitmq.com/docs/confirms) and an atomic credit have separate effects. Reuse the receipt on retry and inspect attempts around recovery. |
| Index updates · `/workshops/junior/indexes` | Compare [saved offsets](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html) with document versions. Two deliveries can represent one change. |
| Auction Night · `/workshops/junior/auction-night` | Compare one line with per-lot ordering, then check whether Bo’s bid gets to storage before the bell. |
| Midnight Drop · `/workshops/junior/midnight-drop` | Keep the pool installed. Measure app capacity separately from [cache freshness](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside) on the twelve deals. |
| On call · `/workshops/junior/on-call` | Locate [saturation](https://sre.google/sre-book/monitoring-distributed-systems/) using app and database readings from the same wave. |

### Junior planners

The [ticket drop interview problem](https://www.scalemysystems.com/learn/b-ticket-drop) motivates starting capacity before the sale. [Kubernetes node autoscaling](https://kubernetes.io/docs/concepts/cluster-administration/node-autoscaling/) informs the separation between pending Pods and machines. [Hourly commitment accounting](https://docs.aws.amazon.com/savingsplans/latest/userguide/sp-applying.html) informs the last two plans. Durations and credit rates are game assumptions.

| Scenario | Fixed forecast comparison using initial policy unless specified |
| --- | --- |
| Room to grow · `/workshops/junior/room-to-grow` | 94.70% served initially. Scheduling four nodes six hours early serves 99.24%. Fixed provisioning, twelve minimum Pods and seven hours serve 100%. |
| The second rush · `/workshops/junior/second-rush` | Releasing immediately doubles starts from five to ten and lowers service from 96.86% to 94.50%. Five extra nodes eight hours early and a 25-hour idle delay serve 99.21% for 524 credits. |
| Buy or rent? · `/workshops/junior/buy-or-rent` | Zero idle delay cuts the short job from 676 to 644 credits. Four purchased machines with a zero cloud minimum cost 2,388 credits over the quarter. Four 90-day commitments cost 1,800. Both pass. |
| The hosting bill · `/workshops/junior/hosting-bill` | Covering eight for 90 days costs 3,600 credits. Covering three costs 2,040 at the same 98.65% service. |

## Dispatch desk update

The [job scheduler interview problem](https://www.hellointerview.com/learn/system-design/problem-breakdowns/job-scheduler) inspired a narrower New Grad question. When two workers are busy, who gets the next turn? On the same morning rush, FIFO, strict urgent priority and weighted scheduling deliver 0/8, 10/2 and 7/5 on-time urgent/routine parcels respectively. Only the last meets both promises at $10/hr.

The depot’s Node.js producer runs off the board. Public fiber carries its [Celery-compatible tasks](https://docs.celeryq.dev/en/stable/getting-started/introduction.html) to RabbitMQ. [Redis is another supported broker](https://docs.celeryq.dev/en/stable/getting-started/backends-and-brokers/index.html). The exercise uses RabbitMQ throughout. The game assigns one task per free worker and groups the application rules on the broker panel. Real [RabbitMQ priorities](https://www.rabbitmq.com/docs/priority) depend on queue configuration and delivery behavior.

## Order fulfillment

The depot now shows Node.js on each board. Guided experiments use two workers and the same workload for each comparison. The older review below predates this split.

| Decision | Seeded outcomes at 7143 and 4919 |
| --- | --- |
| [Delivery order](https://www.rabbitmq.com/docs/queues#message-ordering) versus [successful dependencies](https://docs.celeryq.dev/en/stable/userguide/canvas.html) | Parallel ships three too early. One at a time ships two valid orders by pickup. Both attempt to ship unavailable stock. Chaining ships three on time and cancels the fourth. |
| [Grouped delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-understanding-logic.html) | Job IDs print three outdated labels. One group prints two correct labels by pickup. Order IDs print all three correctly. Assume one unacknowledged delivery per group, with confirmation after processing. |
| [Correlating messages](https://www.enterpriseintegrationpatterns.com/patterns/messaging/Aggregator.html) | Both stores ship four orders during healthy practice. At 5 s a Node.js restart loses the payment for order 2 and stock for order 3 in memory. PostgreSQL saves both and raises the lease from $18/hr to $30/hr. Providers do not resend consumed confirmations. |

## Festival poster update

I played all three goals from Scenarios in fresh Chromium sessions at 1250 and 390 px. I used Finish now, switched the diagram controls by keyboard and opened the completed card again. Both sessions returned to Opening day with a fresh board. The earlier New Grad review below predates the extra goal.

| Goal | Result |
| --- | --- |
| Opening day | With no publication event, Cloudflare raised fast replies from 0 to 10 of 13. |
| A last-minute correction | Overwriting the poster left three incorrect replies after the deadline. Overwrite and purge cleared all three and kept eight replies within 100 ms. |
| The collector’s edition | Overwrite and purge returned all ten current requests correctly but broke three saved links. Publishing versioned files served all 13 correctly, with seven fast replies and three origin fetches per location. |

At 4.3 s, a saved link at the far location missed the cache and fetched Poster-v1 from Node.js. A separate simulation test set both purge delays to zero. The overwrite still returned v2 for that link.

## New Grad progression review

December 13, 2026 · All 18 goals passed across six Tutorials and four Campaigns.

I opened each card from Scenarios in a fresh Chromium session, followed the prompts, edited through the board controls, measured and advanced with Next goal. I used Finish now to shorten replays. This checks progression and results. It does not evaluate the feel of every replay at normal speed or freehand canvas interaction. I also completed the four Campaigns at 390 px with Start on my own and reopened each completed card at goal 1. After reloading, Review lesson reopened the story on all four boards.

The table pairs the browser solutions with reproducible measurements from the New Grad simulation fixtures at seed 7143. The tests also cover seed 4919. Each comparison starts from the fixture board for that goal, so a player's carried-over board can give different starting numbers.

| Scenario | What changed and what passed |
| --- | --- |
| Your first web server | Connected the request path, met the deadline on every request and read back the new value. |
| Catalog launch | Scaling PostgreSQL raised timely reads from 0.55% to 100%. During the sale, a 10-connection pool raised them from 2.26% to 97.39% at $43/hr. |
| Guestbook | Moved the note to SQLite on the app host. One write and its readback succeeded with no separate database server. |
| Festival poster | Edge caching raised fast replies from zero to eight of 13. Compared purging with versioned URLs and served the new poster on every read. |
| Dispatch desk | A 2-to-1 split served seven urgent and five routine jobs. Ordering by key eliminated three premature steps. |
| Public market | Closed the bypass to eliminate two leaks. Checking ownership at commit raised correct reads from 50% to 100%. |
| The viral blog | The $40/hr database exceeded the budget. Redis with a one-second lifetime reached 100% timely reads at $33/hr and 123 stale replies against a limit of 200. Compared FIFO and LRU across two access patterns. |
| The night shift | Endpoint routing raised correct results from four to eight. Scoped permissions raised them from five to eleven. Limiting traffic to four per second doubled timely replies on the constrained path from ten to twenty. |
| Premiere Night | Prioritizing previews raised the count ready by six seconds from two to eight. All eight HD jobs finished at $16/hr. Publishing through S3 accepted the intended output and rejected the other attempt. |
| Last seat | Checked the hold ID and expiration at commit. Incorrect outcomes fell from five to zero. |

The playthrough exposed a walkthrough that missed a machine upgrade and a board-copy failure during eviction changes. Both were fixed and replayed. Guestbook and Last seat also spend less time waiting for the decisive event.

I separately played both goals of Midnight Drop and On call in Junior. Both start with PgBouncer configured. Midnight Drop tests capacity and price freshness. On call changes the bottleneck between incidents.

## Earlier campaign review

December 9, 2026 · Scale Me to the Moon

The New Grad review covered all nine workshop chapters and three standalone scenarios. Three reviewers split the publishing, rendering, and storage exercises. A separate walkthrough followed a fresh player from the landing page through the first-server tutorial. The earlier Mid-level review changed eight exercises. Its results are included below.

The [implementation follow-up](#implementation-follow-up) records the changes made after the New Grad review. The [Junior playtest](#junior-playtest) and [Junior implementation follow-up](#junior-implementation-follow-up) cover the previous pass. The [Junior interview and gameplay review](#junior-interview-and-gameplay-review) covers the earlier worksheets. The [Junior scenario flow and profile follow-up](#junior-scenario-flow-and-profile-follow-up) records the current nine chapters and their playthrough.

## Red New Grad playthrough and design record

December 10, 2026 · Local working tree

Played from the title screen in a fresh browser save. Ran all 28 prediction experiments, read their results and handoffs, opened each scenario brief, edited the installation through the game UI, and earned all 28 workload passes across twelve chapters. The table follows the desk order. Launch day and Stay online needed return visits to clear their earlier workloads. Also finished the separate **Play Tutorial**, used keyboard wiring, opened the shared menus and relevant equipment inspectors, replayed Lost receipt at 1× with a pause, confirmed that the Transit Alerts installation survived reload, and inspected Guestbook at 390 px. Most repeated benchmarks used **Finish now**. Coverage is the red New Grad chapter route. Older standalone and higher-rank boards are outside this pass. [Chapter inventory](../../app/src/lib/campaign/chapters.ts) · [Benchmark and saves](../../app/src/lib/campaign/WorkshopGame.svelte#L190)

### Findings in player-impact order

1. **The controls obscure the actual problem from the first chapter.** The Guestbook lesson sent me to the right machine, where Storage binding was the ninth of fourteen machine settings. The build palette offered sixteen items. Selecting Embedded SQLite and removing PostgreSQL produced zero acknowledgements and zero matching reads. Installing the SQLite file on Node.js made both counts one. The lesson needs to distinguish an installed file from a binding and direct the player to both. At 390 px, Storage binding occupied the last visible row of the inspector. The separate controls tutorial already demonstrates a smaller surface. Build offers the next machine, placement shows a target, and the cable prompt names both ends. [Workshop inspector](../../app/src/lib/campaign/WorkshopGame.svelte#L486) · [SQLite installation](../../app/src/lib/campaign/equipment.ts#L103) · [Guestbook execution](../../app/src/lib/campaign/workshop-run.ts#L290)
2. **The natural next button can skip the teaching step.** After Catalog launch passed, **Next workload** opened the Connection pool exhaustion brief. **Try interactive lesson** was available inside it. The small chapter button reveals the full lesson/scenario sequence, while the desk lists the first lesson alongside each chapter. On completion, lead with the next untried lesson, retain a direct **Play scenario** option, and show where the player is in the sequence. [Chapter navigation and result footer](../../app/src/lib/campaign/WorkshopGame.svelte#L384)
3. **The lesson can assume an installation the player has to discover.** Watch Party held app capacity fixed in practice. On the chapter board, adding and wiring Redis barely moved timely reads, from 0.32% to 0.71%. Redis plus a 2× app passed at 100% for $37/hr in the final replay. Ordered history’s lesson explicitly held partition and index order fixed. Applying its cursor fix alone still yielded a single aggregate zero until I also set both index fields. In Fleet planning, changing warm minimum and provisioning on the inherited 1× app left both profiles at 55.86% and 12 lease credits. The lesson assumes three installed slots. State the assumptions in the handoff and show when the active installation differs. [Practice configurations](../../app/src/lib/campaign/learning-lab.ts) · [Fleet profiles](../../app/src/lib/campaign/workshop-run.ts#L54)
4. **Shared installations need visible consequences across workloads.** Inserting PgBouncer and routing the app through it passed the pool exercise, but rerunning the already-passed Catalog launch with that installation gave 0% timely reads. Restoring the app-to-database path brought it back to 100%. The Launch day fleet that passed its later exercises ran Watch Party at 100% for $45/hr against a $42/hr limit. Historical pass badges and the currently installed design answer different questions. Show which design earned a pass and give the player an explicit way to adapt the current board or restore a known passing design. [Shared save and pass recording](../../app/src/lib/campaign/WorkshopGame.svelte#L190)
5. **The scorecard often tells me what failed after I need to know why.** Eviction displayed **No sample** until I connected Redis to the origin. The missing route can be explained in the delivery trace, below Run details. Ordered history and Hold expiration showed only **Customer promises met 0** at the top across several different failures. Lost receipt’s live timeline reported utilization and job counts. The nested Delivery trace showed the two retried jobs and the dead letter. Put the first missing hop or violated rule beside its goal, and label scenario-specific events on the board and timeline. [Disconnected-workload evidence](../../app/src/lib/campaign/workshop-run.ts#L42) · [Result evidence placement](../../app/src/lib/campaign/WorkshopGame.svelte#L587)

### Playthrough notes

Numbers below come from the game UI. Each scenario benchmark used the workshop’s fixed seed 7143. Lesson comparisons use seed 1927 and an isolated board. Where several controls were changed across attempts, the final result describes the resulting installation. [Lesson replay](../../app/src/lib/campaign/learning-lab.ts#L438) · [Scenario replay](../../app/src/lib/campaign/WorkshopGame.svelte#L190)

| Chapter | Workload | What happened in play |
| --- | --- | --- |
| Guestbook | Store a guestbook with SQLite | The unavailable-file experiment returned 0 acknowledgements versus 1 with the file open. The scenario passed after installing SQLite on the app, selecting its binding and removing the standalone database. The visitor trace showed HTTP 200 for both operations. |
| Catalog launch | Catalog launch | Raising PostgreSQL from 1× to 2× moved timely reads from 0.71% to 100% and author rereads from 0 to 2, for $40/hr. A clean first transfer from lesson to board. |
| | Connection pool exhaustion | The lesson’s 2 → 4 connections admitted 4 → 8 queries. Installed PgBouncer, routed app → pool → database and chose 8 connections. The board admitted 16 queries. The result initially read **No sample** with no pool. |
| The viral blog | The viral blog | Reducing the practice TTL from 8 s to 4 s raised stale replies from 76 to 234. That surprised me and made the refresh timing matter. Adding Redis passed the scenario’s latency, freshness and lease goals. |
| | Choose a cache eviction policy | The practice sequence favored arrival order 2–1. After wiring the cache to PostgreSQL, the scored sequence favored least recently used 2–1. This was a genuine application of the lesson to a changed access pattern. |
| Launch day | Watch Party | The lesson showed shared caching isolate origin load. The final passing installation needed Redis and a 2× app, delivering 100% timely reads and both author rereads for $37/hr. |
| | Grow a live service | The staged launch produced fewer web replies in practice, 6,608 versus 6,729, so the raw count needed context about offered traffic. The scenario stayed at 250 users under both launch timings on the small fleet. A later capacity change brought the rerun to 506. |
| | Plan the serving fleet | Three installed slots made the readiness controls consequential. The first such replay reached 100% opening and 95.49% steady but overspent on steady traffic at 28.4 credits. Reserving two brought steady cost to 16.4, within the 17.8 cap. |
| | Drain a serving instance | Draining prevented reply loss. The app needed three installed slots for two to remain ready. The final score showed zero lost, two ready and two remaining. |
| Premiere Night | Festival opening | The lesson showed that HD priority could cost previews. Three slots at arrival order produced 5 previews by opening. Preview priority at the same $24/hr yielded all 8 previews and all 8 HD copies. |
| | Private delivery | Connected FFmpeg to Amazon S3. Published renditions rose from 0 to 1. The accepted job and the upload arriving during the outage gave the wiring change a clear purpose. |
| Dispatch desk | Urgent dispatch | Arrival order got 0 urgent and 8 routine parcels in time. Strict urgent priority got 10 and 2. Weighted 2:1 got 7 and 5 with the same workers and lease. |
| | Ship in order | Parallel processing yielded three premature shipments. FIFO per key got all three shipments by the deadline with none premature. The lesson also showed the throughput cost of serializing globally. |
| Lost receipt | Lost receipt | Changed repeated writes to reuse a receipt and broker acknowledgement to After commit. The retry replay settled 6, duplicated 0 and quarantined 1. Opening Delivery trace exposed the attempts and the dead letter. |
| The night shift | Route requests by endpoint | Started at 4 of 8 correct. Added and connected the search app, set its endpoint and switched NGINX to match endpoints. Reached 8 of 8. |
| | Least privilege | Listing-owner writes raised correct requests from 5 to 7. Setting reads to the report worker scoped to that resource raised them to 11. The short brief needed the caller/resource cases made visible. |
| | Gateway rate limiting | Unlimited yielded 100 timely redirects and 10 timely articles. Two admissions/s gave 20 and 20, failing the redirect goal. Six gave 60 and 20 and passed. Two groups made the tradeoff readable. |
| Last seat | Hold expiration | The expiry setting and seat-plus-hold matching still scored zero until Check at changed to Database commit. The aggregate result did little to distinguish timing, identity and commit point. |
| Chat catch-up | Ordered history index | Needed the compound cursor, partition by Channel and matching compound index order. The first two edits left the same aggregate zero. The third passed. |
| | Chat catch-up after reconnection | Changed Celery from Latest offset to Committed offset and delivered both events. The concept transferred directly once I found the differently labeled setting. |
| | Late-joining audit reader | Extending retention alone left the absent auditor at zero. Added a second consumer, set Audit and Committed offset, and connected it to Kafka. Both audiences then got all 32 records. |
| Index updates | Nearby-driver index | Changed Elasticsearch to Committed offset. Its returned version advanced from 1 to 2, reusing the chat concept on a derived copy. |
| | Search index ingestion | Reusing earlier deduplication knowledge and ignoring the stored version produced one distinct page and one index write, down from two writes. |
| Stay online | Transit Alerts | The lesson assumes a 2× app and an existing cache. On the measured direct design with that app size and a $33/hr lease, the 2 s TTL gave 94.29% timely-current reads and the 1 s TTL gave 98.26%. Both author rereads stayed fresh. |
| | Lose an ingress path | Added a second public fiber directly to the app. Fault qualification rose from 0% to 100%. The independent-path lesson transferred cleanly. |
| | Read-after-write routing | Installed a replica and wired both the writer and app to it. Public reads alone left 19.2% on time and no fresh reread. Resizing app to 3× and replica to 4× with that routing yielded 100% and one fresh author reread. |
| | Serve reads with the writer offline | The previous workload’s installed replica and read path already passed all fault cases. A good moment to show the same design satisfying a new customer promise. |
| | Remote commit acknowledgement | Local commit recovered the healthy edit and lost one acknowledged edit. Waiting for the replica recovered the healthy edit and lost zero acknowledged edits. |

### Decision record

**Shipped baseline observed in this playthrough.** Equipment and policy behavior are shared across workloads. The New Grad UI renders the rank-wide build palette and rank-wide settings for selected equipment. Practice experiments isolate one change. Scenario boards let players wire and configure a reusable chapter installation. These choices give the game consistent machines, reusable player knowledge, and room for experimentation. They also make it possible for the next exercise to inherit a misleading board state.

**Proposal 1 · Give each workload its own visible controls.** Keep the shared equipment, policies, simulation and file format. Declare the build choices, editable fields, field options, and relevant wire actions per workload. In Guestbook, foreground the app’s storage binding, the SQLite installation action and the old database. In Festival opening, foreground worker count, dispatch and the two film classes. In Ordered history, foreground the three related fields and show a page-boundary example beside them. Surface inherited settings that can affect the score, with their current values and a way to restore the workload baseline. Keep the complete editor in an explicitly chosen sandbox or advanced view. This retains physical building, diagnosing and replaying while shrinking the number of unrelated choices a new player has to scan. Keep terminology aligned across the lesson, brief, inspector and result. [Rank-wide palette and inspector](../../app/src/lib/campaign/WorkshopGame.svelte#L422)

**Proposal 2 · Condense the journey into rounds inside fewer substantial scenarios.** Keep the short experiments focused on one causal change. Give a returning service successive customer promises, reveal a few more controls each round, and end with a combined replay. Start with a Catalog capacity and connection-pool sequence. Introduce each separately, then grade both timely replies and safe burst admission on one installation. Chat is the stronger second prototype. Teach the page boundary, then reconnect, then ask one configuration to serve live and audit readers. Index updates can serve as the transfer exercise reusing offset and idempotency knowledge. Introduce the genuinely new idea before asking the player to combine it with familiar ones.

**Why these proposals belong together.** Combining workloads under the current editor increases the number of plausible controls and failure explanations at once. A focused editor by itself makes familiar one-setting exercises quick to finish but leaves few decisions with tradeoffs. Together, a focused surface and cumulative rounds let difficulty come from preserving several promises with one design. The best existing examples are Dispatch’s competing deadlines and Fleet planning’s separate opening and steady budgets.

**What to validate before a wider rollout.** Compare the current and focused versions of Guestbook and one multi-round chapter with first-time players. Record time to find the relevant control, unrelated controls touched, whether players can explain the first failure and its customer effect, and whether they can carry a decision into a changed workload. Verify that completing each round opens its next lesson, that historical passes identify their saved design, and that a one-step bad choice has a visible consequence. Revisit the control scope if players need frequent access to hidden settings to understand a result. Revisit chapter consolidation if players can reproduce the settings but cannot explain which promise each one protects.

**Implementation status at the playthrough.** The initial review added this decision record. The navigation proposal has since been implemented in the [scenario flow follow-up](#scenario-flow-follow-up).

### Scenario flow follow-up

The title screen’s Scenarios desk now shows one card per New Grad chapter. A card opens the goal brief directly. The extra confirmation and separate lesson card previously split the same decision across two places. For a fresh goal, **Start lesson** leads and **Skip to goal** stays secondary. After an experiment has been tried, the brief leads with **Start goal** and keeps **Review lesson** available.

The lesson footer advances from **Run experiment** to **Start goal** after showing the comparison. Starting the goal puts the lesson’s next-step text on the board and uses the teaching handoff to open the relevant inspector or Build. The previous **Explore this on my board** action offered a separate route. The new handoff gives the player one action and a visible place to begin. The goal selector sits with the board notices so both stay reachable. Closing a lesson returns to its brief. Older lesson links can still open the lesson first and then show the brief.

Results use the same score readings for all three outcomes. **Goals missed** sends the player back to the board. **Goal complete** names the next unfinished goal and opens its brief, where its lesson can lead. **Scenario complete** shows the final goal’s readings and returns to the New Grad selection with the chapter marked Complete. Goal passes and the chapter save still use the same underlying progress. The standalone build tutorial uses the same completion destination and wording.

Keep this sequence when changing scenario content. Put customer goals in the opening brief, reserve the experiment for prediction and feedback, and put the next board action where the player can see it when the lesson closes. Keep a single primary action at each stage. Use the final result to return to the selection and use intermediate results to advance the chapter. The separate work on scenario-specific controls can use this sequence without adding an entry point or a second finish path.

Verification covered a fresh Catalog run through both goals, a failed measurement and retry, keyboard navigation into the next brief, and completion back at the desk. It also covered keyboard wiring in the standalone tutorial and the New Grad lesson at 390 px. Local screenshots are in `docs/game/screenshots/new-grad-flow/` in order of play. [Scenario desk](../../app/src/lib/factory/ScenarioDesk.svelte) · [Lesson actions](../../app/src/lib/campaign/LearningLab.svelte) · [Board and results](../../app/src/lib/campaign/WorkshopGame.svelte) · [Progress routing](../../app/src/lib/campaign/chapter-progress.ts)

## Priorities

1. **Verify customer outcomes before announcing success.** The first-server tutorial can finish without a delivered reply in a diagnostic replay. The storage exercises grade work at the database or server and skip the trip back to the customer. Gate the tutorial on an observed timely read and fresh author reread. Give the storage exercises a specific write acknowledgement and readback to verify.
2. **Show the metric that makes a decision costly.** Preserve the existing same-workload replay. Put queue depth next to the read deadline, cache freshness next to origin work, and HD completion next to previews and worker lease. Apply the standalone catalog lease limit in its workshop counterpart so excess capacity carries the same consequence.
3. **Make the live board explain the result.** Start with a visible queue at the catalog database and customer profiles at the fiber handoff. A player should be able to locate the wait, identify who is affected, and see recovery before opening an inspector.

## New Grad findings

### First request and storage

| Exercise | Observed behavior | Proposed change |
| --- | --- | --- |
| **Your first web server** · `/tutorial` → `/workshops/new-grad?chapter=first-server` | Keyboard placement and wiring worked at 390 px. A partial build survived reload, pause and resume worked, and completion unlocked Redis hot-key caching. The cable prompt describes dragging even when the destination has keyboard focus. In a simulator-only reply-path block, the same tutorial finished after recording 130 reader visits and one author visit with 0% satisfaction for both and 0% uptime. The normal run had 100% for all three measures. | Describe Enter as a wiring option when the destination is focused. Require evidence of a timely delivered page and a fresh author reread before the completion message. |
| **Embedded guestbook** · `/scenarios/embedded-store` | The unbound remote address produced zero stored signatures and replies. Local storage produced 16 signatures and 49 successful HTTP responses. Changing only the HTTP return address to an unbound destination preserved the 16 signatures and passing grade with zero replies. | Show the acknowledgement and a readback of the same signature. Provide an actual reachable remote store if the exercise asks players to decide where the data should live. |
| **Moonberry Pi and SQLite** · `/scenarios/moonberry-pi` | Disconnected yielded zero database operations and replies. Connected passed with 33 operations and 31 HTTP replies, including nine `404`s. The details label the aggregate as successful round trips. A return-address probe still passed with 33 operations and zero HTTP replies. | Grade successful responses by status and show a client readback. Represent SQLite as an in-process database call, or explicitly identify the packet animation as a simulation abstraction. |

The tutorial uses seed 7143 at 26 reads per second. Its observation follows a three-second warmup and a five-second sample. Both storage probes used seed 7143 and 60,000 game milliseconds. The blocked reply and changed return addresses were diagnostic variants outside the ordinary New Grad controls. [Tutorial measurement and completion](../../app/src/lib/factory/tutorial.ts#L69) · [Cable prompts](../../app/src/lib/factory/tutorial-prompts.ts#L109) · [Guestbook model](../../app/src/lib/campaign/classic.ts#L9) · [Pi score](../../app/src/lib/campaign/legacy-stacks.ts#L8) · [SQLite execution model](https://www.sqlite.org/serverless.html)

### Publishing and caching

The matched publishing runs used seed 7143 with five seconds of warmup and 30 seconds at peak. Miss counts refer to the peak window. The listed leases describe each design at the quoted hourly rate.

| Scenario or exercise | Matched replay and player-facing finding | Proposed change |
| --- | --- | --- |
| **The viral blog** · `/factory?contract=blog` | The 8 s and 0.5 s cache lifetimes both served all 3,111 reads within 200 ms, returned both fresh author rereads, and cost $33/hr. The shorter TTL cut stale public replies from 1,154 to 22 and increased cache misses from 434 to 630. Public freshness is optional, and the passing result makes it easy to leave before comparing that tradeoff. | Put stale public replies and origin work beside timely delivery. Keep author freshness a separate promise. Offer a direct path to replay with another TTL from the result. |
| **Catalog launch** · `/factory?contract=catalog` | The installed cache and level-one primary served 182 of 3,261 reads on time, with 119 waiting at the database and a $33/hr lease. The level-two primary served all 3,261 on time, reduced the sampled queue to zero, and cost $45/hr. Larger primary levels added cost without improving timely delivery and exceeded the $52/hr cap. The baseline’s **Inspect database** action opens the live inspector with `Waiting —` and `Incoming Awaiting traffic`. | Keep the measured queue and its workload label in the inspector alongside the next-size preview. Preserve the lease cap and the matched workload. |
| **Redis hot-key caching** · `/scenarios/redis-hot-key` | Direct reads served 25 of 3,111 on time for $28/hr. Adding the cache served all 3,111 on time at $33/hr and returned 1,154 stale replies. The main comparison shows only timely delivery. | Bring freshness, cache misses or origin load, and cost into the comparison. Give the two customer groups different visible promises. |
| **Database capacity** · `/scenarios/primary-capacity` | The starting design includes the same preinstalled cache as Catalog launch. Sizes 2, 3, and 4 each passed at 100% timely delivery, for $45, $57, and $69/hr. The browser showed the $69 pass with cost in the details. | Make the fixed cache visible and apply the $52/hr lease constraint. Compare the peak database queue as well as the deadline and bill. |
| **Cache expiry** · `/scenarios/cache-expiry` | All three TTLs served 3,111 reads on time at $33/hr and returned two fresh author rereads. The 2 s setting alone meets the stale-reply limit. The extra origin work is absent from the result. An uncached diagnostic run returned zero stale replies alongside only 25 timely reads. | Pair the stale-reply limit with timely delivery. Show misses or origin work on each replay so players can explain the cost of a shorter TTL. |
| **Cache eviction** · `/scenarios/cache-eviction` | The two-entry cache saw `featured → archive → featured → new → featured`. FIFO hit once and LRU twice. Changing only the fifth read to `archive` reversed the result to two FIFO hits and one LRU hit. The exercise shows the total and hides the eviction sequence. | Show the two resident slots, the eviction, and the resulting origin fetch. Offer the contrasting trace to show why the better policy depends on reuse. |

| Cache lifetime | Stale replies during the surge | Cache misses during the surge |
| --- | ---: | ---: |
| 8 s | 1,154 | 434 |
| 4 s | 486 | 447 |
| 2 s | 162 | 475 |
| 1 s | 78 | 544 |
| 0.5 s | 22 | 630 |

All five TTLs are available on the blog board. The Cache expiry worksheet offers 8 s, 4 s, and 2 s. An additional simulator-only blog topology wired the cache to an unrelated primary while authors kept the original writer. Public reads returned v1, authors reached v3, and the score reported 100% timely, two fresh author rereads, and zero stale public replies at $45/hr. The scorer took the expected dataset from the selected cache path. The guided New Grad board does not expose that topology. Anchor expected dataset identity in the publication being requested before selecting the cache route. [Standalone goals](../../app/src/lib/factory/scenario-menu.ts#L46) · [Catalog forecast and inspector](../../app/src/lib/factory/FactoryGame.svelte#L280) · [Campaign recipes](../../app/src/lib/campaign/catalog.ts#L29) · [Expected dataset](../../app/src/lib/factory/engine.ts#L592) · [Eviction trace](../../app/src/lib/campaign/storage-network.ts#L63) · [Redis cache-aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/go/) · [Redis eviction](https://redis.io/docs/latest/develop/reference/eviction/)

### Rendering

The benchmark is deterministic, with eight films, 16 jobs, a quarter-second engine step, and a six-second opening. All 12 fixed designs were graded correctly against the eight-preview promise. The mixed policy below was also reproduced in the live browser run by pausing at 0.25 s and then changing the scheduler.

| Worker pool and policy | Previews at opening | HD at opening | Last preview | Batch finished | Lease |
| --- | ---: | ---: | ---: | ---: | ---: |
| Two, arrival order | 3 | 2 | 17 s | 21 s | $16/hr |
| Two, previews first | 8 | 0 | 4 s | 20 s | $16/hr |
| Two, arrival order then previews first at 0.25 s | 8 | 1 | 6 s | 22 s | $16/hr |
| Three, previews first | 8 | 1 | 3 s | 15 s | $24/hr |
| Four, previews first | 8 | 4 | 2 s | 10 s | $32/hr |

- **Premiere night** · `/video`. **Finish batch** completed the work and removed the button while leaving the compact result at the opening snapshot. Menu → **Live controls** revealed completed HD work. The opening result should stay fixed while a visible batch-close result reports time and outstanding work. The initial instruction to start and watch the workers should point to the live control that starts the clock. The browser restored the prior opening summary and archive after reload. [Video results and controls](../../app/src/routes/video/+page.svelte#L71)
- **Worker capacity** · `/scenarios/worker-capacity`. One worker failed with six previews. Two and four each finished eight previews, yielding “No change” on the goal, although HD at opening rose from zero to four. The campaign model omitted lease. Show what the equivalent $16/hr and $32/hr pools buy. [Worker exercise](../../app/src/lib/campaign/catalog.ts#L47) · [Render metrics](../../app/src/lib/campaign/models.ts#L39)
- **Preview scheduling** · `/scenarios/render-priority`. Two workers switching from arrival order to previews first gained five previews and had two fewer HD copies at opening. The main comparison showed the preview gain, and HD was in collapsed details. Show both output counts. Keep non-preemption so a policy change affects the next job a worker takes. [Scheduling exercise](../../app/src/lib/campaign/catalog.ts#L49) · [MediaConvert job priority](https://docs.aws.amazon.com/mediaconvert/latest/ug/setting-the-priority-of-a-job.html)

## Visual and motion recommendations

In a live Catalog launch replay, the machine was labeled `Queued` and vented smoke while the benchmark panel showed the missed read goal. On the first-server board, live satisfaction was available after opening the fiber inspector. The queue, customer impact, and resulting decision would be easier to connect if those cues appeared together on the board. [Existing floor states](../../app/src/lib/factory/Map.svelte#L146) · [Audience inspector](../../app/src/lib/factory/FactoryGame.svelte#L1411)

| Where | Trigger and treatment | What the cue should make clear |
| --- | --- | --- |
| **Catalog database inlet** | Show a short stack of pixel request tiles and an exact waiting count. Grow and drain the stack from simulated queue depth. Pulse the machine’s vent briefly when incoming demand exceeds capacity and the backlog begins to grow. Use a separate failure glyph on a recorded rejection or timeout. Keep the measured peak visible in the inspector after replay. | Waiting is distinct from a failed request. After a correct upgrade, the stack drains as more shoppers receive timely replies. |
| **Fiber handoff** | Pin compact Reader, Author, Shopper, or Creator profiles for the cohorts in the scenario. Give each a pixel portrait, its promise, and a fulfilled/offered count over a labeled recent interval. Indicate when the interval has no sample. Selecting a profile highlights an actual recent request and its reply, including a failure where available. | Service can satisfy one customer group and miss another. A database write or cache hit contributes to the profile when the promised customer outcome has occurred. |
| **Blog cache and reply path** | On a stale hit, let the returning page show `Served v2 · Latest v3` with a distinct glyph. On expiry, trace the next miss to the primary and show the refresh returning. Keep a readable outcome label in the trace after the brief animation ends. | A reply can be fast and stale. Expiry improves freshness and sends additional work to the primary. |
| **Premiere night film slate** | Give each film separate Preview and HD slots that fill on their own completion events. Mark the six-second opening and keep that checkpoint visible while pending jobs continue. A close panel shows the true batch finish time and the worker lease. | Priority shifts which work gets through before opening. The game still accounts for work completed after that deadline. |

Use the simulation’s snapshots and outcomes to drive visual cues. When paused or in reduced-motion mode, preserve the current queue, elapsed checkpoint, and customer counts in a static view. Keep short text, glyphs, and counts paired with color. On a narrow viewport, allow the profile summary to collapse into a line that still shows the affected group and outcome. Review one live transition, the replay after one change, and the same settled state without motion.

## Earlier Mid-level changes and evidence

Eight exercises were updated to expose outcomes already present in the simulation or to test a more complete customer promise. The common measurement view now saves the last two designs and restores their comparison on reload. Secondary effects can appear next to the graded metrics. Old gateway and remote-commit passes use earlier grading versions and require qualification against the revised promises. [Scenario definitions](../../app/src/lib/campaign/catalog.ts#L63) · [Measurement view](../../app/src/lib/campaign/Mission.svelte#L20)

| Exercise | Decision and measured consequence |
| --- | --- |
| **Per-key ordering** | Parallel dispatch attempted three shipments before reservation and shipped none correctly by 8 s. Global FIFO avoided ordering errors and shipped two on time. FIFO per order shipped all three on time without an early shipment. |
| **Queue starvation** | All policies finished the same 18 jobs. Arrival order met 0 urgent and 8 routine deadlines. Strict urgent priority met 10 and 2. Weighted scheduling met the required 7 and 5. |
| **Warm capacity** | In the 60 s replay, one warm instance reacting to traffic achieved 82.96% timely at 27.6 lease credits. Prewarming ahead of the published surge times at the same minimum reached 95.49% at 35.6 credits. Two warm instances reacting reached the same 95.49% at 32.8, within the 34-credit budget. Three warm instances reacting reached 100% at 40.4. |
| **Read-after-write routing** | Routing all reads to replicas served 100% on time but returned the previous edit to the author. Using replicas for public reads and the primary for the author preserved 100% timely service and a fresh author reread. Routing all reads to the primary reached 19.68% timely in the same replay. |
| **Reserved capacity** | The same workload reached 95.49% timely for reservations of zero through three. Spend was 28.4, 22.4, 16.4, and 18 lease credits. Two was the only option within the 17.8-credit budget. |
| **Remote commit acknowledgement** | An editor published normally, published again during a replica link cut, and then the writer failed. Local acknowledgement accepted the isolated edit and lost it after failover. Waiting for the replica withheld that acknowledgement and lost zero acknowledged edits. Both recovered the healthy edit. |
| **Gateway rate limiting** | In a 10 s surge with 410 redirects and 20 article reads, unlimited admission delivered 36 timely redirects and 13 timely article reads. A cap of two per second delivered 19 and 20. Caps of four and six each delivered 38 and 20 and passed. Four produced 370 ingress refusals and two other failures. Six produced 350 ingress refusals and 15 other failures. |
| **Graceful scale-in** | In a 31 s run, both treatments retired the same copy and left two ready peers. Immediate termination lost one in-flight reply at 16.6 lease credits. Draining lost zero at 16.8. |

## Comparators and verification

- **Introductory learning.** AWS Cloud Quest pairs a guided, hands-on build with a challenge that learners validate. System Design Sim’s Cache Money and Hello, Load Balancer use fixed demand and customer performance requirements. Preserve Scale Me to the Moon’s visible request paths and same-workload replays while making the validation step explicit. [AWS Cloud Quest](https://aws.amazon.com/blogs/training-and-certification/introducing-the-new-aws-cloud-quest-ai-powered-practice-hands-on-building-and-a-path-to-official-aws-badges/) · [Cache Money](https://systemdesignsim.com/challenges/cache-money) · [Hello, Load Balancer](https://systemdesignsim.com/challenges/hello-load-balancer)
- **Architecture decisions.** AWS GameDay uses realistic workloads for outages, cost optimization, and architecture decisions. System Design Sim’s URL shortener challenge combines traffic phases, failures, latency, errors, and cost. Google SRE’s customer indicators support grading a timely or fresh result against the offered work. [AWS GameDay](https://aws.amazon.com/gameday/) · [URL shortener challenge](https://systemdesignsim.com/challenges/url-shortener) · [Google SRE Workbook](https://sre.google/workbook/implementing-slos/)
- **Verification scope.** Isolated browser sessions covered the landing flow, the New Grad scenario inventory, keyboard play, a 390 px viewport, pause and resume in sampled live modes, partial tutorial layout restoration, and saved comparison restoration. The fully wired blog and catalog upgrade figures, counterexamples, and some choice sweeps came from the actual simulator entry points. The Mid-level implementation passed 737 tests and built successfully. Type checking reported zero errors and 44 warnings. The subsequent New Grad review passed 743 tests across 75 files.

## Implementation follow-up

- **First server and storage.** The tutorial requires at least 95% timely reader outcomes in its sample and a timely author reread of the latest edit. The keyboard prompt includes Enter. Guestbook and Moonberry Pi measure a write acknowledgement and an HTTP readback of the same record. Both guestbook designs deliver those replies, and only embedded storage meets the one-server objective. The Pi worksheet uses the web server’s in-process storage path. [Tutorial gate](../../app/src/lib/factory/tutorial.ts) · [Client probe](../../app/src/lib/campaign/storage-probe.ts) · [SQLite execution model](https://www.sqlite.org/serverless.html)
- **Publishing.** The worksheet compares the public deadline, freshness, cache misses, and lease. Cache expiry grades both delivery and freshness. Database capacity uses Catalog launch’s $52/hr cap and shows the peak queue. On the catalog workload the $45/hr upgrade clears 119 waiting requests and raises delivery from 182 of 3,261 on time to all 3,261. Viral blog displays peak misses and stale replies together and opens cache tuning from the result. The unrelated-origin probe still returns fast physical replies and now misses the public service goal because the dataset is wrong. [Worksheet goals](../../app/src/lib/campaign/catalog.ts) · [Surge scoring](../../app/src/lib/factory/surges.ts)
- **Eviction.** Each policy shows cache hits, origin fetches, evicted entries, and the two slots after each read. Both traces run with the selected policy. The contrasting last read demonstrates why the advantage reverses. [Eviction model](../../app/src/lib/campaign/storage-network.ts)
- **Live system state.** Catalog shows animated queue tiles with a waiting count and a distinct rejection cue, and the database inspector keeps the measured queue visible beside the upgrade preview. Fiber profiles show five-second customer outcomes, including pending requests, and open recent traces. Blog displays stale version numbers and completed fetches after expiry. Paused and reduced-motion states keep the labels and counts. [Factory board](../../app/src/lib/factory/FactoryGame.svelte) · [Queue feedback](../../app/src/lib/factory/Map.svelte)
- **Rendering.** The workshop shows previews and HD at the opening, batch finish time, and worker lease. On the live board the film slate shows each output progressing independently. Premiere night keeps the six-second opening result visible when the player finishes the batch and records the finish time and outstanding jobs separately. [Render worksheets](../../app/src/lib/campaign/models.ts) · [Premiere night board](../../app/src/routes/video/+page.svelte)
- **Regression tests.** The suite checks a blocked tutorial reply, a storage readback with a missing reply, the catalog lease cap and queue depth, the freshness and origin-work tradeoff, an unrelated cache origin, both eviction traces, and the cost and timing of different render pools. All 762 tests passed across 75 files. The production build passed, and type checking reported zero errors and 44 existing warnings.
- **Browser verification.** The 390 px walkthrough covered keyboard wiring, tutorial pause and resume, workshop handoff, storage readbacks, worksheet replays, and the separate opening and batch results after reload. Desktop runs checked Catalog launch’s live queue and measured upgrade and The viral blog’s matched TTL result, live customer profiles, and stale reply return path.

## Junior playtest

The Junior workshop contains 18 chapters. Sixteen worksheets and two buildable outage drills also appear as direct scenarios on the Junior desk. The desk adds two distinct boards, **Market Day** and **Auction Night**. The **Upload rush** and **Lost receipt** contracts in the unranked Queue Workshop (`/queues`) were reviewed because they use the same simulation and expose choices the Junior worksheets hide. The findings below describe the game before the Junior fixes.

### Highest-impact findings

1. **The three-tier blog awards success before the customer receives a reply.** The connected worksheet produces 66 database operations and 55 completed round trips, but its only goal is one database operation. With just the app's return route broken, the same seeded simulation produces 65 database operations and zero completed round trips. This diagnostic changes the fixture outside the worksheet's one cable control. Grade a delivered publish acknowledgement and a fresh readback of the same post. Show the exact hop that prevents delivery. Keep a healthy competing read so players can compare a disconnected link with a slow one. [Three-tier model](../../app/src/lib/campaign/legacy-stacks.ts#L18) · [Microsoft N-tier architecture](https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/n-tier)
2. **Auction Night never tests a bid that crosses closing while in flight.** The only boundary bid arrives at 5,030 ms for a 5,000 ms close. With that schedule, commit checks with independent servers and server-read checks with per-auction queues both clear wave two at 50 ms p95. The former is a sound design for this fixture. The latter fails when the same higher bid arrives at 4,980 ms, reads at 4,990 ms and reaches commit at 5,020 ms. Pick a clear contract, such as “the bid must commit before the bell,” and grade the crossing case. The existing arrival order can stay. Keep multiple sound designs and give per-auction queues their own reason to exist, such as a measurable cost to repeated losing attempts during a hot-lot flood. The worksheet currently forces server-read checks to make per-auction serialization necessary. [Auction workload and rules](../../app/src/lib/factory/field-db/scenarios.ts#L10) · [Worksheet setup](../../app/src/lib/campaign/catalog.ts#L125) · [PostgreSQL Read Committed](https://www.postgresql.org/docs/18/transaction-iso.html)
3. **The receipt worksheets hide the consequence of recovering work twice.** Worker acknowledgements and Dead-letter queue share the same two settings and workload. Both pre-enable idempotent writes. In the live Lost receipt contract, acknowledging after commit without idempotency still completes all six valid writes and quarantines one malformed write, but applies a duplicate effect. That fails the combined contract and would satisfy both worksheet thresholds. Expose the committed-but-unacknowledged attempt and its replay. Let the worker lesson grade recovery and duplicate effects together. Give the dead-letter lesson a retry-limit choice with one transient failure that recovers and one malformed job that consumes retry slots until it is isolated. [Worksheet model](../../app/src/lib/campaign/models.ts#L48) · [SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html) · [SQS dead-letter queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html)
4. **The shared-compute grade accepts a 25% loss of web replies for the same preview output.** With one render slot, 2,436 web replies and two previews finish. Two render slots deliver 1,830 web replies and two previews. Both pass, and preview totals are also equal at the sampled 10, 20, 30 and 40 s checkpoints. Add offered requests and a web deadline, then make the extra slot useful for a real preview deadline in a second load profile. Compare a fixed allocation with slots that can return to web service after the render backlog drains. [Shared compute model](../../app/src/lib/campaign/operations.ts#L22) · [Worker allocation](../../app/src/lib/factory/worker-pool.ts#L8)
5. **The CDN and firewall grades stop at device behavior.** The CDN receives eight synthetic requests through its selected edge and immediately emits eight HTTP 200 replies. The origin choice feeds the request to the firewall and never follows the origin response. There is no asset identity, content check, origin fill, or measured origin demand. The firewall checks the presence of a forward result for one public and one internal path. Its exercise does not observe returned responses. Give the CDN run a cold asset, a repeat, and a changed asset version. Grade what viewers receive, origin requests or bytes, and delivery time. For the firewall, use a few legitimate public request classes and one staff-side check, and show public responses alongside requests stopped at the perimeter. [Edge and firewall worksheet model](../../app/src/lib/campaign/classic.ts#L22) · [CDN node](../../app/src/lib/game/nodes/cdn.ts) · [CloudFront cache misses and origin requests](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/controlling-origin-requests.html)

### Findings by level

Worksheet IDs below use `/scenarios/{id}` directly and `/workshops/junior?chapter={id}` in sequence. The standalone access and database boards have their own routes.

| Level and address | Matched replay and next change |
| --- | --- |
| **Lose an app server** · `lose-an-app` | Trip the only app and 0/384 outage reads are timely. A second app wired only to the balancer still delivers 0/384 after App 01 fails. Completing its database path delivers 384/384 for either app fault. Preserve this distinction and the reverse-path trace. In practice a shared database outage still delivers 0/384, so label the result “App faults qualified” and show the remaining shared dependencies. |
| **Capacity after a failure** · `survivor-capacity` | Two small apps deliver 54–55/1,440 timely outage reads per test and peak at 22 queued. Upgrading just App 02 makes the App 01 fault pass. The opposite fault still delivers 54/1,440. Three size-1 apps at $76/hr, two size-2 apps at $84/hr, and two size-4 apps at $116/hr each deliver 1,440/1,440 for every tested app. Show lease and capacity after losing the largest app, and add an explicit efficiency target that leaves more than one passing build. Keep separate app-fault rows. On the 390 px board, the qualification table sits below the map and wiring controls. Put the latest outcome next to Qualify design so the player can see it immediately. |
| **Buffer capacity** · `buffer-admission` | Two workers with 6 → 16 slots complete 11 → 14 of 14, reject 3 → 0, and cost $12 → $15/hr. p95 among completed uploads rises from 6 → 9 s because the bigger buffer admits work that would have been refused. Put both admission and completion on the main result. |
| **Asynchronous acknowledgement** · `async-receipt` | Inline to buffered changes timely receipts from 0/14 → 14/14 and completions from 7/14 → 14/14. Completed-job p95 grows from 2 → 9 s and lease from $10 → $15/hr. The worksheet shows only “Customer promises met” and drops the formatted receipt row from its measurements. Use two numeric meters with the offered denominator, and display late and rejected separately. |
| **Worker acknowledgements** · `worker-ack` | On handoff gives 5/6 valid writes and reports two lost jobs, including the malformed one. After commit recovers 6/6 with four redeliveries. Use separate valid-job and malformed-job outcomes and expose the duplicate-effect comparison from the live contract. |
| **Dead-letter queue** · `dead-letters` | After commit moves one malformed job to the dead-letter queue. The same acknowledgement switch solves the preceding exercise. Make the allowed delivery count, time to quarantine, healthy job deadline, and recovery after repair observable. |
| **Resource ownership** · `market-day-policy` | Anyone or Merchants editing returns 5/9 correct with two wrong edits. Owner-only editing combined with merchant-only reading also returns 5/9, now with zero wrong edits and four legitimate guest reads blocked. Public reads + owner edits pass 9/9. Put the four guest reads and the owner-edit and denied-edit samples in separate rows so the two failing designs read differently. |
| **Market Day** · `/access/market-day` | Browser replays confirmed Merchants editing changes the tea price from 15 to 99, and the owner rule passes 9/9. Preserve the final-policy replay. Make the Guest, Ada and Bo profiles visible near their stalls, with the last correct or incorrect receipt and link to the record. The current dashboard and trace inspector already hold the evidence. |
| **Atomic conditional writes** · `auction-night-check` | Server-read checking produces one wrong outcome even though a later bid leaves the correct final row. Commit-time checking produces no wrong outcomes. Show Ada and Bo's two read values next to the actual stored pair after each commit, then pin the receipt that went out before the later repair. |
| **Per-auction serialization** · `auction-night-queue` | With server reads fixed, independent servers produce one wrong reply, one global queue makes 16 replies late, and per-auction queues clear the run. In the combined board, atomic writes also let independent servers pass. Reveal that interaction so the lesson teaches when coordination at the service layer is worth its cost. |
| **Closing-time checks** · `auction-night-closing` | With closing off, the last bid wins after the bell and the score finds one wrong reply and one record error. Add the in-flight crossing case and display admission, read, commit, and bell on the same clock. |
| **Auction Night** · `/database/auction-night` | Desktop play cleared both waves. The all-auction queue with atomic checks is correct but has 16 late replies and 700 ms p95. Independent servers with atomic checks and per-auction queues with atomic checks both clear the wave at 50 ms p95. Preserve the request inspector. On reload the board starts at wave one while scorecards for the later wave remain in Results. Offer to resume the last opened wave with its applied rules. |
| **Serve static assets at the edge** · `edge-cdn` | Origin vs edge scores 0 vs 8 edge replies. Neither path shows a customer receipt or origin work. Compare actual delivery for both paths and show the first cold fetch, subsequent hits, and the workload served at the origin. |
| **Filter at the firewall** · `firewall-rules` | Both policies emit four public forwards. Permissive admits four internal-path probes and the public-path policy admits zero. Keep those two cohorts. Grade delivered public searches and explicitly label internal-path attempts at the public boundary. |
| **Share compute with render jobs** · `shared-workers` | Zero, one, two, and three render slots finish 0, 2, 2, and 2 previews and return 2,436, 2,436, 1,830, and 0 web replies. Only one and two slots pass. Show slot occupation over time and give the web audience a meaningful service target. |
| **Link bandwidth** · `network-bandwidth` | 32, 64, and 128 bytes/s complete 4, 8, and 16 jobs by 2 s. All 16 are admitted. At 64 bytes/s, all packets cross the link by 2 s, but eight still need processing time. Show transmission and completion separately so the player can locate the delay. |
| **Network send buffer** · `send-buffer` | 4, 8, and 16 slots reject 12, 8, and 0 packets at the adapter. Make its drop location visible and compare a sharper and a paced burst on the same total traffic. |
| **Server admission queue** · `server-queue` | All 16 packets cross the link, but 4, 8, and 16 server slots complete 4, 8, and 16 respectively. The score currently shows the same completion totals as the bandwidth ladder. Show rejection at app admission, queue size, and time to drain alongside network admission. |
| **CPU contention** · `cpu-contention` | 2, 8, and 16 threads finish 0, 7, and 16 jobs by 2 s. With 8 threads all 16 enter, zero drop, and nine are still active. The wider queue does not supply more CPU. Combine the link and compute choices after the four individual tutorials, with a lease or finite budget so maxing every control has a cost. |
| **Three-tier blog** · `three-tier-blog` | The working link produces 66 database operations and 55 delivered round trips in 60,000 game ms. The disconnected mode produces zero of each. The return-path diagnostic (65 operations, zero replies) verifies that database activity alone cannot grade the promise. |
| **Queue Workshop, Upload rush** · `/queues` | With 16 slots and sustained demand, 2 workers acknowledge 26/36, finish 16/36 and refuse 10 at $15/hr. 4 workers acknowledge 36/36 but only finish 31/36 at $25/hr. 6 workers acknowledge and finish all 36 for $35/hr. Preserve this paired profile and link it from the two upload worksheets. |
| **Queue Workshop, Lost receipt** · `/queues` | On handoff delivers 5/6 with no quarantine. After commit without idempotency delivers 6/6, quarantines one and repeats one write. Turning on idempotency keeps 6/6 and one quarantine with zero duplicates. Keep the independent controls and carry the strongest comparison into the ranked chapters. |

### Art and live feedback

| Screen and trigger | Board treatment and player takeaway |
| --- | --- |
| **Outage survivor queue** when an app loses power or comes back | Mark the dead chassis with a power icon and a text state. Give quarantined routes a different dashed pattern from intact routes. Stack amber tiles at the surviving server as its queue grows. Keep separate counters for waiting, late replies, and rejected requests. Place a Reader profile by the fiber with the share of delivered reads within 200 ms and a link to the last missed round trip. The player can distinguish no route from a route that is too slow. |
| **Upload and retry belt** on admission, receipt, timeout and quarantine | Have the receipt travel back to the Creator while the upload tile stays in the queue. On timeout, show the same job number returning with a new attempt badge. Mark a malformed job in a separate dead-letter tray, and distinguish “retry pending” from “duplicate write.” An upload profile should show timely receipts and completed uploads against offered work. Preserve the live queue-depth and oldest-age charts. |
| **Auction board** around overlapping reads and the closing bell | Show one horizontal timeline with the closing marker and a row for each lot under load. Give each bid a request tile, a check marker and a commit marker. A bidder profile shows accepted, outbid, closed or delayed along with the resulting winner and price. The current result and floor bulletin already flag late bids. Keep those and use the timeline to show what caused the wait. In the global queue, a single line visibly holds unrelated lots. |
| **Market stalls** when a price changes or an edit is denied | Use portraits for Guest, Ada and Bo. Pulse a price tag only when the stored record changes. Send a declined receipt back to its caller and leave the price steady. Show each cohort's latest expected and actual outcome, including a guest blocked by a restrictive read rule. |
| **Packet and shared-compute boards** when work backs up | Use separate slots at the adapter and server plus a small worker strip. Let packets drift through the link at their modeled speed, hold in a visible waiting stack, and flash a distinct rejection marker at the rejecting stage. For shared compute, show web and film work competing for the same numbered slots. Pin the returning browser reply and finished preview to their respective customer profiles. |
| **CDN and three-tier paths** on a cold fetch or missing return | Use the same asset or post identifier on outgoing and returning tiles. Show an unfilled edge frame for the cold fetch, then show which version the edge serves. For a missing blog return, pin the write acknowledgement where delivery stops and keep the visitor's receipt pending until the timeout. |

Use simulator snapshots for all counts and customer outcomes. Check each treatment at onset, recovery and pause, with the same state available in labels and exact counts when motion is reduced.

### Replay and sources

- **Measurement.** Every offered setting combination across the 16 worksheets ran through `measure`. Upload worksheets use a deterministic 14-upload schedule and the queue's 16 s close. Receipt worksheets share the seven jobs and 12 s close, despite a 22 s worksheet interval for both pairs. Access uses nine authored requests through 15 s and a 20 s worksheet measurement. Auction uses authored traces and a 200 ms per-request threshold. The closing-boundary case moves only the final bid. The packet diagnostics replay the same 16 eight-byte packets at 10 ms increments, capture the 2 s deadline, and drain to 10 s to distinguish late work from losses. The extended drain, three-tier reply-route perturbation, and closing-boundary perturbation are diagnostic fixtures. [Campaign runtime](../../app/src/lib/campaign/runtime.ts) · [Packet model](../../app/src/lib/campaign/classic.ts#L52)
- **Faults and capacity.** Both buildable drills used seed 7143, a fault from 6 s through 18 s and a 24 s run. Their offered outage reads are 384 and 1,440 respectively. The shared-database cut in Lose an app server is available in practice. Shared compute uses Sandbox seed 3 for 60 s with random incidents disabled. [Qualification runner](../../app/src/lib/redundancy/trial.ts) · [AWS Fault Injection Service tutorial](https://docs.aws.amazon.com/fis/latest/userguide/fis-tutorial-stop-instances.html) · [AWS static stability](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel11-bp05.html)
- **Comparable exercises.** System Design Sim's Queue It Up applies a traffic spike to the same system. AWS GameDay puts system changes in a scenario with observable consequences. Azure's Queue-Based Load Leveling pattern and Google's SRE discussion of cascading failures explain why a backlog can absorb a burst and still miss a deadline under sustained load. OWASP's authorization guidance supports checking the target listing as well as the caller's identity. [Queue It Up](https://systemdesignsim.com/challenges/queue-it-up) · [AWS GameDay](https://aws.amazon.com/buildon/gamedays/) · [Azure Queue-Based Load Leveling](https://learn.microsoft.com/en-us/azure/architecture/patterns/queue-based-load-leveling) · [Google SRE](https://sre.google/sre-book/addressing-cascading-failures/) · [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- **Verification.** Fresh Chromium sessions covered Junior desk selection, workshop entry, 390 px keyboard placement and cable selection, outage pause and resume, qualification and workshop progress after reload. Desktop sessions ran the two Market Day policies and both Auction Night waves, including the archived second-wave bid result. The mobile worksheet showed and restored both receipt attempts, and the live queue retained its waiting count while paused. The remaining worksheet choices, survivor layouts, and altered traces were measured through the simulation. All 762 tests passed across 75 files.

### Junior implementation follow-up

The workshop now has 19 chapters. **Size the request path** follows the four packet lessons. Direct scenario routes remain available. Earlier measurements for recipes with revised grades are retained under their original version, and the revised challenges qualify against the new targets. Auction Night reopens the last wave with its applied rules and lets the player replay that workload from the start. Its earlier scorecards remain available in Results.

| Lessons | What the revised playtest measures |
| --- | --- |
| **Lose an app server** and **Capacity after a failure** | The qualification result names the tested app faults, and the brief identifies the shared balancer and database as separate practice faults. During a replay, the Reader profile links to a trace and distinguishes late replies, queue rejections and other failures. The surviving apps show their waiting stacks. At the $84/hr limit, three small apps at $76/hr and two upgraded apps at $84/hr both clear every app fault. Two maximum-size apps still meet the read target and fail the $116/hr lease. |
| **Buffer capacity** and **Asynchronous acknowledgement** | A two-worker queue with six outstanding slots finishes 11 of 14 uploads and rejects three. Sixteen slots admit and finish all 14 while the completion p95 rises from 6 s to 9 s. With inline processing, zero creators receive a receipt within one second. The worksheet displays receipt and completion counts together and links to the sustained-load comparison in the Queue Workshop. |
| **Worker acknowledgements**, **Dead-letter queue** and **Lost receipt** | The delivery trace shows the same job number returning after a committed write loses its acknowledgement. After-commit acknowledgement with repeatable writes applies one duplicate. The idempotent destination settles all six valid jobs with no duplicate. One allowed delivery settles only four jobs and quarantines two valid jobs. Three deliveries settle all six and quarantine the malformed payload at 9 s. Six leave the malformed job unresolved at 12 s. In the standalone contract, repairing and redriving the quarantined job commits that same job at 14 s. |
| **Resource ownership** and **Market Day** | The worksheet separates guest reads, owners’ edits and denied wrong-listing edits. On the board the Guest, Ada and Bo cards show expected and actual decisions and link to the latest receipt. Price tags animate when the stored value changes. |
| **Atomic conditional writes**, **Per-auction serialization**, **Closing-time checks** and **Auction Night** | Bo’s bid arrives at 4,980 ms and reads at 4,990 ms. The storage decision happens at 5,020 ms, after the 5,000 ms bell. A server-read check accepts it even with per-auction serialization. A commit-time check declines it and leaves Mira at 102. With commit-time checks, independent servers and per-auction queues each deliver all 29 correct receipts within 200 ms. Per-auction queues cut storage checks from 28 to 24 at the expense of service-side coordination. One global queue leaves 19 responses late. The board shows arrivals, reads, storage decisions and the closing marker together. |
| **Serve static assets at the edge** and **Filter at the firewall** | Direct origin delivery is fresh on 8/8 replies and touches the origin eight times. The CDN without invalidation reduces origin trips to two and serves two stale posters. Adding invalidation keeps all eight replies fresh, with five within 100 ms and three origin fetches. The firewall exercise sends feed and search requests through the actual network. Both policies return four public replies. The public-only policy blocks both staff-path attempts at the firewall. |
| **Shared compute** | One fixed render slot finishes both regular-day previews and only two of four premiere previews by opening. Two fixed slots finish all four but leave 71 of 85 premiere web requests late or unfinished. Lending the two slots back after rendering meets both previews and all 85 web deadlines. The board shows work on each of the three numbered slots. |
| **Packet lessons** and **Size the request path** | The same eight missed deadlines have three different explanations under the individual controls. At 64 bytes/s, all packets transmit and eight finish late. An eight-slot send buffer drops eight before transmission. An eight-slot server queue receives all sixteen and rejects eight at admission. The combined lesson prices the four resources. For the paced trace, a 12-credit build finishes at 3 s and a 13-credit build finishes at 2.43 s. Both pass the 17-credit cap. |
| **Three-tier blog** | The broken app return address executes two database operations and delivers zero replies. The slow database link completes all three round trips and returns the competing reader after the 120 ms deadline. The connected link replies to the reader in 57 ms and delivers the author’s acknowledgement and keyed readback. The trace identifies the last hop reached by each request. |

The worksheet readouts, queue tiles and standalone customer cards render simulation snapshots. Pause freezes reported state, and the labels carry waiting, failure, timing and customer results in reduced motion.

The CDN and shared-compute worksheets use fixed arrival schedules and explicit service times so a policy change can be replayed against the same work. The browser runs covered desktop Market Day and Auction Night, mobile keyboard wiring and outage qualification, and 390 px reduced-motion checks for pause, queue recovery, origin and edge comparisons, blog replies and saved results. The production build succeeded. All 769 tests passed across 75 files, and Svelte reported zero errors and 44 existing warnings.

## Junior interview and gameplay review

Reviewed December 9, 2026. The current Junior workshop covers 21 chapters. The best exercises make players choose between competing goals and show what happened to each request. App outage qualification, Auction Night, the upload queue, and the author rename already do this. The main gaps are a misleading queue result label, an incorrect firewall label, and several workloads that teach a single answer because their timing or access pattern stays fixed.

### Changes in priority order

1. **Distinguish a committed write from an acknowledged job.** In Dead-letter queue with one delivery allowed, the browser shows **Jobs completed 5**, **Valid jobs settled 4**, and **Valid jobs quarantined 2**. The trace accounts for all six valid jobs. Four committed and were acknowledged. Job 1 failed before writing and was quarantined. Job 2 committed, lost its worker acknowledgement, and was also quarantined. Label the counters **Distinct valid writes committed**, **Valid jobs acknowledged**, and **Valid jobs quarantined**, and show both statuses on the same job. Preserve the current grade. In Asynchronous acknowledgement, expose the creator's accepted, processing, and ready states for the same upload ID. Make the existing sustained replay reachable next to the burst result so players can see receipts rise while completions fall behind. [Job Scheduler interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/job-scheduler) · [RabbitMQ acknowledgements](https://www.rabbitmq.com/docs/confirms) · [HTTP 202 Accepted](https://www.rfc-editor.org/rfc/rfc9110.html#name-202-accepted)

2. **Rename the firewall lesson to match the layer it teaches.** The scenario advertises nftables, but the decision inspects HTTP `GET` and the request path. The existing replay is a sound demonstration of an HTTP gateway allowlist. Label it accordingly and tie it to Market Day, where a request can reach a public endpoint and still need a per-listing authorization check. If the curriculum needs an nftables exercise, give it a public and private listener so the decision uses addresses or ports. [nftables packet header matching](https://wiki.nftables.org/wiki-nftables/index.php/Matching_packet_header_fields) · [NGINX HTTP reverse proxy](https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/) · [OWASP object-level authorization](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/)

3. **Replay capacity choices against demand that changes shape.** In Shared workers, two lent slots meet all 85 premiere web deadlines because the web rush starts exactly as the four previews finish. Moving the rush 400 ms earlier in a diagnostic gives the same design four on-time previews and only 39 of 95 timely web replies. Offer separate replays for those timings and show what the player gives up by reserving or lending a slot. Introduce a spare worker or staggered render dispatch if the overlap needs its own graded goal. In Size the request path, make the sharp burst an optional second test with the same 16 packets. The 13-credit paced build finishes in 2.43 s but drops 12 packets at ingress under the sharp burst. A 12-credit build completes both in 3 s. A 16-credit build completes both in 2.43 s. The existing 17-credit limit can support all three comparisons. [YouTube interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube) · [Rate Limiter interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/distributed-rate-limiter) · [AWS load shedding](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/)

4. **Make blog schema and index choices pay off under different workloads.** Today every indexed layout passes the base chapter at 100%, and every unindexed layout serves zero author pages on time. The ordered index cuts the author query from about 121 records examined to five and adds one write per publish. Embedding reduces post-page work from two records to one, with no difference in the base grade. Keep the current browse and rename chapters. Add a small catalog or a write-heavy import as a replay where the player can compare the cost of maintaining the index. Show the actual keys for the post lookup, author reference, and newest-posts index beside the query path. A read-heavy profile can give the cheaper embedded read a visible benefit. Outline that Profiles owns the authoritative name and Publishing owns the posts. The two datasets share one simulated queue, so the result concerns schema and copy freshness. A later service-boundary variant could make Profiles temporarily unavailable and let a product requirement decide if a last-known name is acceptable. [Dropbox interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/dropbox) · [PostgreSQL ordered indexes](https://www.postgresql.org/docs/current/indexes-ordering.html) · [MongoDB data modeling](https://www.mongodb.com/docs/manual/data-modeling/best-practices/)

5. **Give the CDN a second audience with a cold cache.** The current single edge clearly demonstrates the latency, origin traffic, and freshness cost of invalidation. It has one cache, one visitor sequence, and instant invalidation at the same moment the origin changes. An optional second location with a cold edge would show why one site's hit ratio does not predict origin work during a launch. Compare invalidation of the existing URL with a new versioned asset URL, and show the version and origin fetches per location. Keep the current poster update as the first exercise. [YouTube interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube) · [Cloudflare cache behavior](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/) · [Cloudflare invalidation](https://developers.cloudflare.com/cache/guides/invalidate-cache/)

### Evidence by chapter

| Chapters and playable boards | What the matched replays established |
| --- | --- |
| **Lose an app server** and **Capacity after a failure** | A second app with no storage path still delivers 0/384 timely reads when App 01 fails. A fully wired second app delivers 384/384 when either app fails. Under 120 reads/s, upgrading only App 02 yields 1,440/1,440 when App 01 fails and 54/1,440 when App 02 fails. Three small apps at $76/hr and two upgraded apps at $84/hr both qualify. Two maximum-size apps meet traffic targets but fail the $84/hr limit. Moving the fault onset from 6 s to 8 s keeps those verdicts. The shared database failure remains a practice case and the board explains that app qualification covers app faults. [AWS static stability](https://aws.amazon.com/builders-library/static-stability-using-availability-zones/) |
| **Buffer capacity**, **Asynchronous acknowledgement**, and **Upload rush** in `/queues` | With two workers, increasing the buffer from 6 to 16 finishes 11 to 14 uploads out of 14 and raises p95 from 6 to 9 s. Under sustained demand, the same 16-slot buffer with two workers gives 26/36 timely receipts and 16/36 completions by close. Four workers give 36/36 receipts and 31/36 completions. Six give 36/36 for both at $35/hr. The distinction between backlog absorption and processing capacity is already playable on the standalone board. [Job Scheduler interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/job-scheduler) · [Slack's job queue incident](https://slack.engineering/scaling-slacks-job-queue/) |
| **Worker acknowledgements**, **Dead-letter queue**, and **Lost receipt** in `/queues` | Early acknowledgement loses one valid write. Acknowledging after commit recovers it but repeats one effect if the destination ignores the receipt key. Reusing the receipt settles all six with zero duplicates. Three allowed deliveries quarantine the malformed job at 9 s. Six leave it pending at 12 s. Repair and redrive in the standalone board commits the same job at 14 s. The conflicting generic completion label appears at a one-delivery limit. [RabbitMQ acknowledgements](https://www.rabbitmq.com/docs/confirms) · [RabbitMQ dead lettering](https://www.rabbitmq.com/docs/dlx) |
| **Resource ownership** and standalone **Market Day** | Public reads with owner-only edits pass 9/9. Merchant-wide editing scores 5/9 with two incorrect writes. Restricting reads to merchants while preserving owner-only edits also scores 5/9, with no unauthorized writes and four blocked guest reads. Keep those cohorts visible because the aggregate score is identical. [Dropbox interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/dropbox) · [OWASP authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) |
| **Atomic conditional writes**, **Per-auction serialization**, **Closing-time checks**, and standalone **Auction Night** | A server-side read can produce a wrong accepted receipt even if the final winner later becomes correct. In the rush, atomic checks with either independent servers or per-auction queues deliver all 29 receipts correctly and on time. Per-auction queues trim storage checks from 28 to 24. A global queue incurs 19 late replies. A bid admitted at 4,980 ms and decided at 5,020 ms crosses the 5,000 ms cutoff. Preserve the stated storage-decision rule and clarify that it is this auction's contract. An arrival-based auction would need its own durable intake and precise cutoff. [Online Auction interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/online-auction) · [Ticketmaster interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster) · [PostgreSQL transaction isolation](https://www.postgresql.org/docs/18/transaction-iso.html) |
| **Serve static assets at the edge**, **Filter at the firewall**, and **Share compute with render jobs** | Direct origin delivers all eight current assets with eight origin trips and none under 100 ms. CDN without invalidation makes two trips and serves two stale posters. Invalidation makes three trips with eight current and five timely replies. Both ingress policies deliver the four public replies, while the HTTP route rule prevents both staff-path attempts from crossing. For compute, two fixed render slots finish all four previews and leave 71 of 85 web reads late or unfinished. Lending those slots passes the authored schedule. The earlier-rush diagnostic establishes where that result changes. |
| **Link bandwidth**, **Network send buffer**, **Server admission queue**, **CPU contention**, and **Size the request path** | At 64 bytes/s all 16 transmit and eight finish late. Eight adapter slots lose eight at the link. Eight app slots lose eight at server admission. Eight CPU threads drop none but finish nine late. The capstone has seven passing designs out of 81 for paced arrivals, and four of those pass the sharp-burst diagnostic. This progression teaches bottleneck attribution. Exposing the second replay makes workload shape part of the sizing decision. |
| **Three-tier blog**, **Design the blog schema**, and **Rename a prolific author** | A broken app return performs two database operations and delivers zero client replies. A slow database link delivers all three replies but misses the competing reader deadline. The active link meets all three promises. In the schema chapter, all indexed designs pass. Under rename, both references acknowledge in 3 ms with one write and zero stale pages. Embedding with background updates acknowledges in 3 ms and serves eight stale post pages. Waiting completes 74 writes, including the canonical profile write and 73 copies, with zero stale pages and a 528 ms acknowledgement. This is a valid read-cost versus update-cost lesson. The baseline needs a workload where both sides are visible. |

### Review coverage

The 19 worksheets ran through `measure` across all 159 selectable combinations, counting a hidden setting once. The two buildable drills ran through `qualify` and `RedundancyTrial`, with seed 7143, a 24 s run and a 12 s outage at 6 s. I replayed both Auction Night waves, three standalone Market Day policies, the burst and sustained Upload rush profiles, and Lost receipt with redrive. The shifted app fault, earlier web rush, and sharp-burst capstone were simulator diagnostics. The sharp-versus-paced choice already exists in the separate send-buffer lesson.

An isolated 390 px Chromium session covered the landing page, Junior filter, workshop entry, all three standalone routes, direct worksheet measurement, and reload of a saved result. I saw the conflicting job counts on the Dead-letter queue worksheet. The remaining comparisons used the simulation entry points. All 180 targeted campaign, redundancy, queue, access, and field database tests passed. This pass added review findings to the existing report.

### Fixes from the interview review

| Chapter or board | Verified behavior |
| --- | --- |
| **Dead-letter queue**, **Worker acknowledgements**, and **Lost receipt** | The receipt result separates distinct commits, worker acknowledgements, and quarantines. With one allowed delivery, the scorecard shows five valid writes committed, four valid jobs acknowledged, and two valid jobs quarantined. Write 2 has a committed effect and no worker acknowledgement. The job status and its trace show both facts. |
| **Asynchronous acknowledgement**, **Buffer capacity**, and **Upload rush** | The worksheet follows Upload 3 from a receipt at 0 s through processing at 2 s to ready at 4 s. Both worksheets link to sustained traffic. In the Queue Workshop, replaying the same buffered design across profiles produces a paired scorecard. Two workers and 16 slots finish all 14 burst uploads. The same design gives 26 of 36 sustained uploads a timely receipt and completes 16 by close. |
| **Allow public routes at the HTTP gateway** and **Auction Night** | The ingress lesson keeps its original route and uses an HTTP gateway with an NGINX example. It grades four public replies and the two staff requests at the boundary, then links to Market Day for per-listing authorization. The closing-time worksheet identifies the storage decision as this auction's cutoff. |
| **Share compute with render jobs** and **Size the request path** | The alternate workloads are selectable. With two lent render slots, the earlier web rush leaves 56 of 95 replies late with a three-credit pool and zero late with a four-credit pool. The 13-credit packet build completes 16 paced requests and loses 12 sharply grouped packets at the adapter. A 16-credit build with a larger send buffer completes the same burst within the deadline. |
| **Design the blog schema** | The large browse workload rewards the ordered index. On the small import, all 34 publishes meet 200 ms without the index, while 24 do with it. Indexed reads benefit from embedding under the read surge. Both PostgreSQL and MongoDB reference layouts run with the same logical lookup work in this model. The key inspector shows the primary key, reference or copied name, and the ordered author lookup. |
| **Serve static assets at the edge** | One location retains the original freshness and origin-work comparison. With two locations, a modeled late purge allows one stale poster reply. A versioned URL returns all 13 assets fresh, with five origin fetches split across the two independent caches. |

Existing chapter passes retain their progress keys. Updated results with new metrics have separate measurement versions. Chromium checks at 390 px covered keyboard measurement, the paired workload scorecard, legacy pass recognition, and reload of a new result.

## Junior scenario flow and profile follow-up

December 10, 2026 · Local working tree

### Baseline browser walkthrough

Opened Junior from the title screen in an isolated browser save with a development-only rank switch. Read all 21 briefs across 19 chapter cards, opened each scenario-goals menu, inspected a starter machine, checked each Build menu, and measured every untouched starter design. All 21 starters missed. Every Build menu listed 19 tools and every brief lacked a primary action, so the first visible way forward was to close the window. The Node.js inspector on Market Day included 24 editable settings before Connections. Changing market access meant scrolling past render reservations, packet buffers, and unrelated storage options. The original bench displayed the right examples in many exercises, including the upload receipt and quarantine traces, but did not teach players where to find the decision that produced them.

Controlled replays also found an installed-board mismatch. Disconnecting Node.js from PostgreSQL in Three-tier blog or disconnecting NGINX from Node.js in the gateway exercise could still give a passing score, because the benchmark built its own internal service path. The same problem applied to the implied workers in the upload exercises. The earlier Junior interview review remains useful for the authored comparisons. Its worksheet and standalone route results are historical and use different presentation and entry points.

### Design decisions and implementation

- **Nine chapters share one installation each.** Keep separate goals when they isolate a decision or give the player a clear checkpoint. Make the final goal use the preceding decisions where the workload supports it. For example, Request path isolates four bottlenecks before a single sharp-burst budget, and Worker recovery preserves acknowledgement and deduplication while introducing the retry limit. Revisit the number of goals if later browser runs show repeated briefs with no new action or consequence.
- **Junior has an explicit Build list and inspector profile for each goal.** A profile selects the controllable decisions and their valid choices. Build offers two to five equipment types depending on the goal. Machines use the shared equipment and policy registry, and the same installed settings follow the player through the chapter. A tool or setting belongs in a profile when it supports a plausible design choice the workload can explain. New Grad continues to use its sixteen-tool palette with goal-specific inspectors. [Junior profiles](../../app/src/lib/campaign/junior-profiles.ts)
- **Brief, lesson, board, result.** Nineteen goals teach a new decision through a prediction, replay, explanation, and focused handoff. The two capstones reuse those decisions and open with a direct board action. Passing the next unfinished goal opens its brief. Final results list the completed goals and return to the Junior desk. A missed goal leads back to the board with its first issue and the corresponding run evidence when available.
- **Practice takes the current design into new demand.** Arrival pattern, CDN audience, blog traffic, and render-rush timing live in the brief. Practice results are saved separately and link back to the graded run. It is possible to pass a paced benchmark with a design that drops packets on the sharp burst. Keeping one graded workload makes it clear what a completion certifies.
- **Measure the installed choices.** The blog publish and HTTP gateway use the visible cables. The ranked queue requires connected workers and, for writes, a destination. The modeled packet path, CDN, schema cases, and auction apply settings from the machines that own those decisions and require the relevant route. The app-outage benchmark runs the authored fault cases against the same installation and shows a live example case. Earlier grades certified under changed rules remain visible. Existing workload links and progress keys keep their goal identity. The most recent valid older board can seed a new shared chapter. [Installed Junior simulation](../../app/src/lib/campaign/junior-run.ts)

### Updated player walkthrough

| Goal | Lesson observation and scored decision |
| --- | --- |
| Three-tier blog | Wiring the database changed delivered round trips from 0 to 3. The scored run returned the author’s acknowledgement, matching readback, and a timely reader reply. |
| Design the blog schema | The ordered index cut author page work from 120.67 examined records per reply to five. PostgreSQL with the index passed both read cohorts at 100%. |
| Rename a prolific author | The reference and embedded-copy replays showed 0 and 8 stale pages. The indexed reference layout carried forward and passed with no stale pages after acknowledgement. |
| Allow public routes at the HTTP gateway | The allowlist reduced staff requests crossing from 2 to 0. All four public replies still arrived on the installed path. |
| Resource ownership | Owner-scoped edits blocked both wrong-listing attempts. Public reads plus owner edits passed all nine requests. |
| Static assets at the edge | A purge eliminated two stale near-location replies in the one-location lab. Versioned URLs delivered 100% current assets across two locations, with eight fast replies and at most three origin fetches at either location. |
| Buffer capacity | Increasing RabbitMQ from 6 to 16 outstanding slots reduced admission rejections from 3 to 0. All 14 uploads finished. |
| Asynchronous acknowledgement | With the carried buffer, buffered processing gave 14 timely receipts and finished all 14 uploads. The creator trace showed what happened between those events. |
| Worker acknowledgements | Acknowledging after commit raised settled valid writes from five to six when the destination reused receipts. The scored run had no duplicate writes. |
| Dead-letter queue | Three attempts let the six valid jobs settle and quarantined only the malformed job. It kept the earlier acknowledgement and duplicate-write policy. |
| Link bandwidth | A 32 to 64 bytes/s replay changed timely completions from four to eight. At 128 bytes/s all sixteen finished on time. |
| Network send buffer | Eight send slots dropped eight arrivals before transmission. Sixteen slots admitted the entire sharp burst. |
| Server admission queue | With the link held fixed, eight slots rejected eight at the server. Sixteen slots finished the whole batch. |
| CPU contention | Raising CPU from 2 to 8 threads increased timely completions from zero to seven with no admission drops. Sixteen threads met the lesson deadline. |
| Size the request path | Carrying every previous maximum over budget missed the capstone. A 64-byte/s link, 16 send slots, 8 server slots, and 8 threads completed the sharp burst for 12 of 17 credits. |
| Share compute with render jobs | Lending idle slots improved the opening-time replay from 16.47% to 100% timely premiere reads. With actual overlap, two render reservations, lending, and a four-slot pool delivered all four premiere previews and 100% timely reads. |
| Atomic conditional writes | Checking when the database writes reduced wrong bids from one to zero. The early lesson kept the rest of the auction small. |
| Per-auction serialization | Switching from one queue to per-auction queues removed 19 late replies during the rush. Independent handlers also met the replay’s deadlines when checks were atomic. |
| Closing-time checks | Enforcing the cutoff at storage reduced wrong replies from one to zero. The in-flight bid’s arrival and storage decision appear on opposite sides of the bell in the trace. |
| Lose an app server | A spare with only a gateway cable scored 0% qualification. Wiring the spare to PostgreSQL qualified both app outages. |
| Capacity after a failure | Both small apps missed at the higher rate. Two 2× apps and a 2× primary qualified both outages at $60/hr against an $84/hr cap. The failed cases identified whether the app or the shared primary was the bottleneck. |

The updated browser run used a single fresh installation per chapter and followed **Next goal** through every intermediate workload. It captured each brief, prediction, replay, inspector handoff and passing result, the selected failed attempts, and the return to the desk for each chapter. The screenshot archive is generated locally under \`docs/game/screenshots/\`. The development preview was used for the baseline and acceptance passes before opening Junior on the regular desk.

The earlier standalone queue workshop remains a place to practice redrive and sustained upload demand. Junior uses the ranked, shared-board flow and the original worksheet simulations for the modeled comparisons. A future playtest can revisit whether the faster sketch labs are enough for a first-time learner to explain the tradeoffs, especially when two designs pass. [Junior screenshot walkthrough](screenshots/junior-flow.zip)

At 390 px with reduced motion, keyboard play reached the lesson controls and board handoff. Reload restored an in-progress benchmark at 1 s, and **Continue** reopened the next unfinished goal. On the edge board, the same purge design passed the one-location practice at 100% freshness and missed the two-location grade at 92.31%. Versioned URLs recovered the full grade. New Grad Catalog still moved from the capacity lesson through its scorecard to the PgBouncer brief. The legacy Market Day and packet lesson links resolve into their new chapters.

The production preview replay passed all 21 goals and showed **Complete** on all nine Junior cards, with no browser console errors. The archive contains 128 screenshots in chapter and stage order. `npm test` passed 740 tests across 58 files. `npm run check` reported zero errors and warnings, and the production build succeeded.

## Blog data lesson and guidance follow-up

Replayed `/workshops/junior/blog-data` in a fresh save after the Junior release. The earlier lesson disabled **Run experiment** until the player guessed a direction. Its final action opened the Node.js inspector with a general instruction in the bottom-left notification. The inspector gave the connection dropdown and **Connect** equal visual weight, and there was no transition cue for **Measure** after the cable was attached. The schema lesson mentioned trying MongoDB, but compared only an indexed and unindexed PostgreSQL layout. The rename lesson compared MongoDB layouts and handed off to the engine selector even when the existing PostgreSQL setup already met the goal.

### Design decisions implemented

- **Teach through a worked example, then test on the board.** The shared ranked lesson window opens with the concept, the next board task, and measured examples with an explanation. **Start goal** is available immediately. Changing and measuring an installation supplies the exercise. Recorded runs use isolated boards, with one setting or layout varied at a time where the lesson calls for a comparison. [Shared lesson window](../../app/src/lib/campaign/LearningLab.svelte)
- **Put the cue beside the next action.** The prompt treatment from Play Tutorial follows the relevant control. In Blog data, the cue advances from choosing a destination to connecting it, then to **Measure**. It follows the selected storage engine through Build, placement, wiring, indexing and rename policy. Closing an inspector points the player back to the relevant machine or dock control. A missed rename opens the setting that can fix it. Routine instruction moved out of the bottom-left notification. Saved-board and action errors still get brief feedback. Other ranked workshops share the contextual handoff and Measure cue. Blog data has additional guidance tailored to its three goals. [Guide rules](../../app/src/lib/campaign/workshop-guide.ts) · [Shared workshop flow](../../app/src/lib/campaign/WorkshopGame.svelte)
- **Grade the customer promise and explain why a layout works.** PostgreSQL joins a post to one current author record with a foreign key. Referenced MongoDB documents also keep one current author name. Embedded names save a lookup per post page and require updating copies on a rename. Both engines can pass Browse and Rename with the appropriate layout. The read surge and the small-blog import already expose the costs of lookups and index maintenance under different traffic. The new lesson and scorecard explain those results using the existing simulation. [PostgreSQL foreign keys](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK) · [PostgreSQL indexes and ordering](https://www.postgresql.org/docs/current/indexes-ordering.html) · [MongoDB data modeling](https://www.mongodb.com/docs/manual/data-modeling/best-practices/#duplicate-data)

| Indexed layout in the rename workload | Writes | Confirmation | Stale pages after confirmation | Goal |
| --- | ---: | ---: | ---: | --- |
| PostgreSQL tables | 1 | 3 ms | 0 | Pass |
| MongoDB references | 1 | 3 ms | 0 | Pass |
| MongoDB embedded names, update copies in background | 74 | 3 ms | 8 | Missed freshness |
| MongoDB embedded names, wait for copies | 74 | 528 ms | 0 | Missed 200 ms deadline |

### Browser replay

On desktop, followed the PostgreSQL path through all three goals and back to the Junior desk. At 390 × 844 with reduced motion, closed and reopened the guided inspector, switched Node.js to MongoDB, followed the cues through Build and placement, wired the new store, and passed Browse with an indexed embedded layout. Measured both embedded rename policies, followed the retry cue to references, passed Rename, and returned to the desk. The browser runs used the UI and the same graded demand and seed (7143). Closing the brief still exposed a board cue. A disconnected run pointed back to the wire action, and reloading a paused run moved the cue to Measure for resumption. New Grad Catalog passed its first goal and pointed to Build for PgBouncer. The rename comparison fit at 320 px. The archive contains 69 screenshots covering briefs, lessons, adjacent cues, measurement, results, retries, menus and return to selection. [Blog data screenshots](screenshots/blog-data-flow.zip)

## Tutorial proofread for technical players

The review assumes CS students and working backend engineers who are learning this game's controls. A cable or an explicit button label can be essential to the handoff. The lesson needs a question the player could reasonably get wrong when designing a working backend. The [tutorial review criteria](campaign.md#reviewing-tutorials-and-workshops) are linked from the playtest skill for future reviews.

| Lesson | Change and evidence |
| --- | --- |
| Play Tutorial | The brief introduces the two separate checks, reader latency and read-your-writes. The board still teaches Build, placement, cable handles and Measure. The opening playthrough returned to Scenarios after 100% on-time reads and one fresh author reread. |
| Three-tier blog | Replaced the unplugged database example with two connected layouts. Changing only the modeled PostgreSQL capacity from 1× to 2× moved the competing reader from 65.47 to 51.84 ms and the full publish and readback from 97.62 to 80.95 ms. The goal still teaches wiring and trace reading. The next goal changes query cost through indexing, and the final goal exposes the freshness cost of embedding copied data. |
| Guestbook | Replaced the open/closed file example with successful writes and readbacks on both PostgreSQL and SQLite. The SQLite design needs zero separate database servers versus one with PostgreSQL. The explanation covers local-file ownership, one writer at a time and why multiple app hosts change the decision. [Choosing SQLite](https://sqlite.org/whentouse.html) |
| App outages | Compared one 2× app with two 1× apps using the same primary and the same total app capacity. The scaled-up app passed zero app-outage cases. The two-app design passed both. |
| Other ranked lessons | Tightened the explanations around the actual decisions. PgBouncer distinguishes waiting for a connection from executing a query. Redis distinguishes origin load from freshness. RabbitMQ distinguishes a durable effect from a broker acknowledgement. Packet sizing separates serialization, admission and CPU contention. Auction Night ties the stale check to a conditional write. [PgBouncer pooling modes](https://www.pgbouncer.org/features) · [Redis cache-aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/) · [RabbitMQ consumer acknowledgements](https://www.rabbitmq.com/docs/confirms) · [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html) |

Proofread and opened all 28 New Grad and 19 Junior ranked lessons in the browser. Each exposed the worked example and an enabled action to continue. Finished Play Tutorial through placement, wiring and measurement. At 390 px, completed Guestbook with embedded SQLite and passed the first Blog data goal through its inspector and scorecard. Also added and wired a second app through the UI and passed both app outages. Standalone production boards and gated ranks were outside this proofread. The archive contains 34 screenshots covering the opening tutorial in order, representative revised lessons, and the mobile runs. [Tutorial proofread screenshots](screenshots/tutorial-proofread.zip)

## Independent workshop review

The follow-up assigned each playable chapter and the opening tutorial to a dedicated reviewer with a fresh save. The [review index](playtests/scenario-review/README.md) links to the walkthroughs, screenshots, proposed story openings, technology primers, and matched balance replays. It records the shared cue and action-placement findings and the verification steps for the next pass. The [review checklist](campaign.md#reviewing-tutorials-and-workshops) now requires the premise before the specs, one tutorial path, skippable named-tool primers, and floating guidance at canonical controls.

During the review, standalone levels moved behind a reversible release switch so the title screen and legacy routes focus on the workshops. The scope kept Play Tutorial as onboarding. The standalone boards and their saves are available for a future review when the switch is enabled. [Release switch](../../app/src/lib/release.ts)

## Junior engineering tradeoffs

The Junior redesign keeps nine chapters and 21 graded goals. The recorded decisions cover the new customer contracts, scoped settings, workload changes, and measured costs of alternative solutions. [Design decisions and browser playthroughs](junior-workshop-design.md)

## Tutorial clarity before Upload Intake

December 13, 2026 · Nine visible New Grad goals and eight Junior goals through Shared render farm. This pass covered the guided tutorial, controls and result wording. It excluded balance changes, hidden chapters, and playthroughs to completion.

The first unclear step was **Look around**. The guided path skips the standard brief, so players could reach a control before seeing the problem. In Guestbook, the menu described a personal site, the opening described an inn, and the cost of keeping a database server appeared only after exploring. The menu and lesson now describe the same inn. Each goal starts with the customer problem and targets, then compares one concrete example before the first board action. Review lesson repeats the example and identifies it as independent of the last run.

| Chapter | Decision to explain |
| --- | --- |
| Catalog launch | Compare arriving and completed queries. Then limit active queries when CPU contention drives up latency. |
| Guestbook | Save and read back the same note using a server or an embedded database. Consider the number of simultaneous writers. |
| Festival poster | A stale scan at 4.3 s is allowed with printed tickets. The app has no grace period and can switch URLs. |
| Dispatch desk | Compare both classes of deadlines and distinguish job delivery order from completion order. |
| Public market | Follow each HTTP entry point, then check who owns the listing when the edit reaches storage. |
| App outages | Test surviving capacity after one failure at 32 and 120 lookups per second. |
| Size the request path | Follow 16 images through the uplink and workers. Distinguish a full buffer from a missed deadline before cutting cost. |
| Shared render farm | The baseline of one preview per second continues during the four extra requests per second. Compare the same five-per-second burst at 14 s and 6 s. |

Chrome checks opened each workload directly, advanced to its example, skipped the story, reloaded the saved attempt and opened the lesson link. The 17 comparison tables fit a 390 px viewport. The scorecard test verifies that an older attempt retains its original metric IDs and pass status when displayed with the revised labels.

Technical references include [node-postgres pool configuration](https://node-postgres.com/apis/pool), [PgBouncer pooling modes](https://www.pgbouncer.org/config.html), [SQLite concurrency](https://www.sqlite.org/whentouse.html), [Cloudflare cache revalidation](https://developers.cloudflare.com/cache/concepts/revalidation/), [RabbitMQ ordering](https://www.rabbitmq.com/docs/queues#message-ordering), [Celery task acknowledgements](https://docs.celeryq.dev/en/stable/userguide/tasks.html), [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [NGINX load balancing](https://nginx.org/en/docs/http/load_balancing.html), [Node.js worker threads](https://nodejs.org/api/worker_threads.html) and [percentiles in Prometheus](https://prometheus.io/docs/practices/histograms/).

## Staff AI interviews

Use the Staff desk or open each chapter at `/workshops/staff/<chapter>`. New players entering a later goal start with the preceding reference design. The following results are from the installed missions with seed 7143. The golden tests also exercise seed 4919.

| Chapter | Opening evidence | Incident evidence |
| --- | --- | --- |
| agent-platform · teams and status | The starter saves no results. Two slots on one or two workers with shared context finish 12 runs for 4,800 tokens. | Acknowledging on completion takes up to 1,472 ms. An asynchronous design returns IDs within 110 ms and uses 129 status reads. |
| agent-platform · surge and recovery | The previous design takes 1,558 ms for support. Separate lanes and added capacity cut that to 418 ms. | Early handoff loses two runs. Retrying from memory repeats five checks. The durable design resumes within 500 ms and completes all 15 runs. |
| knowledge-assistant | Source scans take 960 ms at p95. The reference takes 380 ms and uses 1,600 tokens. | A missed edit and revoked access produce two stale citations and two disclosures. Updating the cache alone leaves the index behind. |
| llm-serving | Chat first token p95 falls from 2,103 to 765 ms. | Losing a slot under longer reports raises it to 7,799 ms. Separate lanes reach 710 ms. Letting spare archive capacity serve chat also passes. |

Browser checks covered Staff listing, guided opening and skip, direct incident entry, measurement, request traces and optional answers. A phone viewport at 1.25 device pixel ratio was resized during measurement. Full solutions, disconnected boards, replay consistency and alternate designs were checked in Vitest. End-to-end manual cable placement and progression through every saved board were not covered.
