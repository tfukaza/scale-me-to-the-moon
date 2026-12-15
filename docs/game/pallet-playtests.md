# Pallet Yard • playtest notes

[Play the eight levels](http://127.0.0.1:5197/preview/pallet-yard) · [Design study](backend-construction-study.md)

Run `npm run dev -- --host 127.0.0.1 --port 5197 --strictPort` from the study worktree's app directory. Progress in this experiment lasts for the page session. Open a level directly with `?level=3` or use the numbered tabs. Try Finish on the initial arrangement, inspect a missed ticket, then change the floor and rerun. Drag a sorter sign onto a pad or click to flip it.

## The spare nozzle • 14 December

[Play the changed load](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=3&extra=1) · [All eight configurations](rocket-kits.md#a-spare-that-fits-twice) · [Recording from 35 s](recordings/kits.mp4#t=35) · [Desktop](construction-images/kits-spare.png) · [Enlarged phone](construction-images/kits-spare-phone.png)

**Hypothesis.** A nozzle sharing one mark with each tank should make the player ask which fields distinguish records. Two matching menu labels solved the earlier order. This time a single connector match admits the spare, a stripe match admits it on the other tank, and adding every gauge loses both wanted pairs.

* The teaching reviewer swept all eight combinations. Each one-mark near miss produced two correct pairs and one extra. Only one build shipped exactly the customer's order. An incompatible pair counts as a shipped row, so the trace now distinguishes a key match from a physical fit. A skip explains the gauge that actually excluded the pair.
* The phone tester found that stepping forward from a mismatch rewound time. The press now compares and acts on one pair before moving on. A fresh 390 × 844 touch test traced the stripe mismatch at 116 ms, stepped to a fit at 158 ms, then returned to the identical 116 ms verdict. Fitting all three gauges skipped both good pairs. Removing Position restored the two engines in 208 ms.
* The independent art review compared live and paused frames against the original RabbitMQ machine. The first press drew six red crosses for two incompatible pairs. Each pair now has a single well and one signal. The input pieces rise from their racks and two little batch plates show why the ram stopped. A second review found the bed offscreen on short phones. Folding away repeated instructions during the trace kept the pieces and red stop in view at widths 360, 375, 390 and 1280. The enlarged packet fills more of the screen and can push the floor below it. Returning to normal size restores the combined view.
* The browser checks exercise rewind, the failed and successful transfer, restoring Twin engines, and both blueprint workloads. Desktop and phone each replayed 16,107 samples across the 88 campaign goals with identical results to the earlier study. The eight original Yard puzzles and campaign progression remain separate.
* All 2,470 tests passed, including the engine and profile boundaries. The sprite atlas matched its bake, the type checker reported no warnings or errors, and the production build succeeded. The 50-second recording has 1,500 frames at 1920 × 1080. At 37 and 43 seconds, watch the spare change tanks. At 49 seconds, both finished units fit in separate wells.

## Miniature blueprints • 14 December

[Play the fourth goal](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits&goal=4) · [Measurements](rocket-kits.md#a-blueprint-can-contain-another-record) · [24-second comparison](recordings/blueprints.mp4)

**Hypothesis.** Six small two-part products should make the difference between copying a value and following a link visible. Keep every finished model inside one well. First edit the shared cone and find every orange model. Then edit an engine and select a different set of products.

* The hands-on reviewer cleared both workloads on a 390 × 844 touch screen. The teaching reviewer independently found the useful reversal. Indexing a copied cone saved 16 ms on the last reply but added 18 ms of writes.
* Both reviewers saw the first failing save lead to a later, unrelated read queue. Trace edit now follows the master, each affected blueprint, index work and acknowledgment. A follow-up phone run accounted for all 51 ms. Before and after labels disambiguate the two orders from crew 1.
* Independent art review found that six anonymous master sockets made the tag dots impossible to follow. Both banks now have matching metal tags. Only the edited component rises. Paused and live checks at 1280 × 910 and 390 × 844 confirmed the two-dot cone leading to rows 3 and 4. Follow-up checks at widths 360 and 390 confirmed the enlarged Next step button stayed in one place for six taps.
* Replay the browser checks with `node tools/art/lunar/verify-works.mjs` and regenerate the four-shot video with `node tools/art/lunar/record-works.mjs --models`. Use the study server on port 5197.

## Rocket kits • 14 December

[Play the first three goals](http://127.0.0.1:5197/preview/pallet-works?chapter=rocket-kits) · [Study and measurements](rocket-kits.md) · [50-second cutaway](recordings/kits.mp4) · [Launch window on desktop](construction-images/kits-launch.png) · [Phone mismatch](construction-images/kits-joint.png) · [Phone match](construction-images/kits-seated.png)

**Hypothesis.** A physical view of one packet could expose the difference between a prepared box, a fresh clone and a bad assembly, even when the request was fast.

* The hands-on tester cleared Launch window and Twin engines on phone and desktop. They followed crew 4's 58 ms miss to crew 5's 118 ms miss, recovered the previous receipt and verified the successful hybrid. They caught mobile zoom changing only its label. The two-row zoom passed retesting at widths 360 and 390. Finish is available beside the packet as well as below the floor.
* The independent art review compared live and paused states with the original queue. Lower Run had scrolled the loaded dock and cutaway out of sight. Both now stay visible on launch at 1280/1.25, 390/2.625, 375/3 and 360/2.75. The shorter input racks cleared the cropped posts. The final 360 px check found no horizontal overflow. Selecting Inspect return seats the assemblies immediately, while live motion retains all six poses.
* The teaching reviewer found that the filter split transfers to a changed audience, and that the press could be solved by matching two identical menu labels. The next join test should require reading two independent marks. The comparison now lets the player look inside the actual stored box and the delivery for the very same request. The old version remains physically present under a red cross. An absent part leaves a ghost.
* The browser run exercised both board sizes, all three lab goals and the changed-fleet transfer. The original 88 goals retained identical checks against the pre-pilot evidence across 16,107 sampled frames per size. Reproduce with `node tools/art/lunar/verify-works.mjs`. Record the close-ups with `node tools/art/lunar/record-works.mjs --kits` against the study server.

## The receiving crane • 14 December

[Play Landing day](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=2) · [A desk doubles](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=2&extra=1) · [18-second comparison](recordings/returns.mp4) · [History across months](http://127.0.0.1:5197/preview/pallet-works?chapter=history-store&goal=3)

**Hypothesis.** Keeping an incomplete answer on the dock should let a player tell a missing source from a delayed reply or a dropped request. On the old board Reading list and Celebrity sampled the last reader in a burst. Some earlier wrong answers looked correct. Others fell off the pad like the disconnected upload in Premiere.

The new crane checks the expected IDs against each returned page. A single blue strap is a direct read, two green straps show a prepared list, and a violet ring means Redis. A missing ID leaves the red stop raised. A pocket watch rises if the response missed its deadline. The receipt distinguishes the time taken from the amount overdue. The same mechanism on Activity history marks day 360 absent when the cursor stops after the five newest days. All ten events arrive once the query continues into the preceding month. This equipment visualizes the first ten requested positions. Unexpected rows are kept on the slip and cannot fill a missing position.

* The independent phone tester cleared all four feed goals. A 28 ms answer lacked #9 because no route included the 256-follower publisher. An 8 s cache produced a 38 ms reply without #11 because Redis still held #9. Both had nine correct entries. A complete answer can still arrive late. Reader 3 took 288 ms at a 200 ms deadline.
* The art reviewer compared both cases with the lost upload, the working RabbitMQ line and a winning return in live and paused desktop and phone views. The mobile crane had been cropped by about 38 native pixels. Reserving space for its posts restored the entire roof through 360 px. The updated dial, seats and falling parcels could be distinguished. No blocking visual issue remained.
* The teaching reviewer swept all 316 settings across Quiet desks, Morning rush, A guest from orbit and Landing day. They found 2, 1, 16 and 8 passing positions respectively. Every win in Landing day split 16 and 256 the same way. An optional extra shift now carries a previous build into a changed audience without losing the original.
* On the extra shift a local desk reaches 32 followers and seven customers return per wave. The original split serves 85.71% correctly within 200 ms. Adding an eight-second cache lowers that to 28.57%. Copying through 32 takes 48 inserts and 650 ms. Retiring stale copies with the lower threshold clears 40 of 42 visits in time, meeting 95%. The reviewer reproduced all four outcomes in the UI and returned to the earlier 100% build. Exactly one of 150 settings passed this workload.

Seed 7143 and the same six-second schedule were used for the matched runs. The [tests](../../app/src/lib/pallet/works/__tests__/returns.test.ts) compare the observed replies with all visits, including any still awaiting an answer at close. The observer leaves the campaign metrics alone. Replaying all 88 starter and winning pairs again returned identical scores at both browser sizes. The browser sweep drew 16,107 sample frames per size. All 2,446 tests, the production build and type checks passed.

## Pallet Works • 14 December

[Play the port](http://127.0.0.1:5197/preview/pallet-works) · [Study](works.md) · [All goals and results](works-results.md) · [27-second comparison](recordings/works.mp4) · [Reproduce the checks](../../tools/art/lunar/README.md#pallet-works-study)

**Question.** Can a player identify the cause of a miss on an unfamiliar board, then see what changed when the next build clears it? The test cases hold demand fixed and vary the installed parts. Replaying one receipt and carrying a compatible build forward make the comparison possible. The wider study adds 44 chapters alongside the eight closer Yard experiments. Its 88 goals include 36 New Grad and 52 Junior workloads.

### What changed after independent review

- **Hands-on play.** The phone playtester could clear Byline and Marketplace but the result initially repeated a throughput figure that had already passed. Keep the last finished run across partial replays. When the next run clears, compare the old failed promise. [Catalog](construction-images/works-pool.png) compares 20 versus four open connections and traces where the same pallet waited. Marketplace can compare 44 versus 32 dollars per hour with 80 successful orders either way.
- **Enjoyment and teaching.** A review of 45 goals found three ways to obscure the original lesson. Byline could return a name older than a completed correction. History let a monthly bucket suffice without ordered rows. Auction skipped its spectators. Service-time reads, a five-device burst and 120 spectator reads now force those distinctions. A successful eviction clears the cache rack without a red dropped parcel. See [the paired tests](works-records.md#replay-findings).
- **Reliability.** The outage review found a reply that could cross a failure boundary uncounted and an exercise that punished a faster replica. The [path tests](../../app/src/lib/pallet/works/__tests__/path.test.ts) reproduce both and check that the visible shelf changes at commit. A mixed workload admits a split or a larger disk with the same corrected hot key. Removing any safeguard breaks the final takeover.
- **Art.** A separate reviewer watched paused and moving desktop and phone scenes against the original RabbitMQ pickup. Paths leaving the deck and cutting under Celery B prompted new bounds for the orthographic router. The signal now briefly illuminates the arriving jack. A tight bend remains near the replica. The [Dispatch switches](construction-images/works-dispatch.png) fit on the front edge. A later review caught an adjacent roof behind a label at 375 px. Staggering three rows and opening parts above the upper pads keeps [the selected machine visible](construction-images/works-marketplace.png) even at 360 × 640. The reviewer rechecked both fixes.
- **Handoffs.** An author-level admission could outlive the deliveries for its readers. The playback now pairs real broker arrivals and worker pickups. On Landing day the first 16 inserts arrive at 204 ms. One leaves for the worker at 210 ms. The last leaves by 510 ms. The art reviewer saw the drain in the recording, then verified it during live phone playback and on pause. An overloaded publisher still leaves a visible backlog. The [line tests](../../app/src/lib/pallet/works/__tests__/line.test.ts) also rewind the same queue.

### What to watch in the recording

| Elapsed | Observation |
|---|---|
| 0–8 s | The same 20 shoppers before and after fitting PgBouncer. Follow the queue from the store back to the app. |
| 8–13 s | Two urgent turns and one routine turn on RabbitMQ. Both kinds of parcel leave the housing. |
| 13–17 s | The public inlet goes offline. Two accepted films can still reach private storage. |
| 17–22 s | An isolated write is refused. A lease changes hands after the writer dies. |
| 22–27 s | A small publisher fills the queue, then the large publisher is read directly. The last small batch drains again. |

The reel uses a fixed deck and selected time ranges. The clock on each scene shows simulated time. For the actual controls, see the screenshots above. At 1280 × 910 (DPR 1.25) and 390 × 844 (DPR 2.625), the browser sweep opened the 88 goals, observed all 88 starter failures, jumped to a receipt, installed example parts with the board buttons and observed all 88 wins. It drew 16,106 sampled frames per size, with no clipped pad captions, page errors or console errors. Dedicated touch checks also fit and undo a part at 360 × 640 and measure the roof clearance at 375 × 812. The original Yard still passed its seven-board replay and the separate two-shift rack tests at five sizes. The full suite passed 2,440 tests in 191 files. Type checking and the production build passed.

The agents verified specific failures and possible wins. To test transfer with people, ask someone who passed On call on a weekday to predict Saturday's bottleneck before changing a part. Then watch whether they trace the waiting pallet or try every setting. The longest calendar runs and fixed placement choices are the least convincing as physical play.

## Watch the machines

[36-second close-up reel](recordings/machines.mp4) · [First six levels at normal speed](recordings/playthrough.mp4)

The close-ups sample the same renderer and simulation as the game. Labels give the playback speed and simulated time. The opening comparison aligns the write with a later read. Other comparisons use the same simulated time in both views. The full playthrough includes the controls, a failed run, and spoilers for the first six puzzles.

| Reel time | What to watch |
|---|---|
| 0–5 s | PostgreSQL lifts a full pallet on the left and an empty one on the right. The stored carton stays put on a read. |
| 5–11 s | RabbitMQ picks from the upper and lower rows. Watch which shelf the warehouse accesses next. |
| 11–15 s | The crane lowers a write. Node.js raises the A contact before the pulse. |
| 15–20 s | One receiver drops the eighth request. Two warehouses keep the same two shapes on separate disks. |
| 20–25 s | Compare the red seals. The replica gets the correction at 366 simulated ms. |
| 25–31 s | The CDN purges the old edition, fetches a replacement, then serves a local hit. |
| 31–36 s | The copy arrives before the visitor. The nearby shelf already holds the new edition. |

## Which poll came back? • 14 December

[Play The claim ticket](http://127.0.0.1:5197/preview/pallet-yard?level=8) · [Watch the 15-second comparison](recordings/intake.mp4) · [Desktop refusal](construction-images/yard-intake-refusal.png) · [Next reply on phone](construction-images/yard-intake-reply.png)

**Hypothesis.** When packets overlap, a player can tell which request got through by following the paper at the intake. Give the waiting upload, active check and rejected check separate places. Show the send time on the reply. The test is whether a player can explain how a successful response can arrive two milliseconds after a refusal.

**Try it.** Move the ID dispenser to **On enqueue**, wire **Write status**, turn the customer dial to **10 ms**, then choose **Finish** and **Show refusal**. Tap the red gate at Node.js or choose **Slow replay**. Follow the white ticket on the spindle and the orange upload behind the lip. Predict what **Next reply** will say. Change only the polling interval while paused. Undo returns to the same instant.

| Time on the first shift | What the floor shows |
|---|---|
| 770 ms | ◆ sends a check. Its answer will travel back through Node.js. |
| 800 ms | The ● upload reaches Node.js. ◆ sends another check. |
| 804 ms | The new check would wait longer than 24 ms to start. The gate ejects ◆. |
| 808 ms | The client sees 503. A different check is in service, ● is waiting and the refused slip is falling. |
| 810 ms | The reply to the **770 ms** check arrives with Running. The successful request was already in flight when the refusal occurred. |

At 810 ms, the aggressive design has sent 49 polls. With 250 ms polling, three checks have left the crane and the upload is already in service. Across the full 4,500 ms workload at seed 7143, the aggressive design produces 314 polls and 83 refusals. The second design produces 17 polls with zero refusals and passes. The physical sockets show the line. Admission uses the processor's wait limit. Counting empty sockets alone cannot predict acceptance.

**What changed after independent play.** The touch tester could initially see a red cross on the customer while the server looked healthy. The teaching reviewer found the 808 → 810 ms sequence looked like an instantaneous retry. The art reviewer traced an orange upload and a rejected poll to overlapping positions at the old socket. The serving request also appeared twice. The new Node.js face takes its cues from RabbitMQ's recessed rail. Waiting paper and cartons sit behind a cast lip. The spindle raises one docket or package. A rejection lifts the red gate and tips the matching ticket out sideways. Each rejected slip falls independently for 32 simulated ms. The three waiting positions, gate, lip and nine poses per falling ticket share the machine's projected origin. The phone's RabbitMQ cable now leaves a separate right jack. The existing fiber hop time remains 4 ms.

The independent art recheck confirmed the waiting carton, working spindle and refusal were distinct on live and paused desktop and phone views. The touch recheck caught the explanation below the fold. It now replaces the ordinary caption for these stops. A further teaching check exposed a change of customer midway through slow replay. The 48 ms replay now stays with the chosen mark until the stop. The same clock drives normal playback and the replay. The [browser check](../../tools/art/lunar/verify-status.mjs) compares the whole paused canvas before and after replay. The [model tests](../../app/src/lib/pallet/__tests__/progress-review.test.ts) check both marks, overlapping ejections, causal order and the alternative run.

**Verification.** Both shifts passed on the five desktop and phone layouts below. The check sampled the new intake as well as both readers in physical pixels, including at DPR 1.25 and 2.625. An initial sample touched the HTML poll button on a 414 px phone. The corrected sample covers the wider, lower metal face and gate. The earlier seven levels returned identical results for all 47 tickets on desktop and phone. Both sprite sheets matched their source renders. All 2,223 tests, Svelte checks and the production build passed.

**Scope.** The earlier response already existed in this particular workload. Other customers can get consecutive refusals. The game only explains a reversed arrival order when the send times show it. The meaning of this distinction for first-time human players remains untested.

## The claim ticket and the late shift • 14 December

[Play level 8](http://127.0.0.1:5197/preview/pallet-yard?level=8) · [Start on the late shift](http://127.0.0.1:5197/preview/pallet-yard?level=8&shift=2) · [23-second comparison](recordings/status.mp4) · [Paused desktop](construction-images/yard-status-ready.png) · [Phone ledger](construction-images/yard-status-ledger.png) · [Teaching script and sources](scripts/pallet-status.md)

**Can the player tell what happened, what was saved and what the customer knows?** A package represents the file. A claim ticket carries its job ID. A receipt records the job mark, the writer, the state and the commit time. On the two physical racks, PostgreSQL shows the latest commit and the customer shows the last delivered reply. A blank square means queued, amber means running and a green check means done. The customer can miss whole steps.

**Try it.** Finish the starter, then choose **First check**. At 34 ms the customer has an ID and a 404. Move the dispenser at Node.js until the customer gets a usable ID. Follow the same job through RabbitMQ and Celery. Where should the printer send its updates? Connect its fiber and try changing the polling interval at the customer crane. Select ◆ and press **Print ready**. At 1,637 ms the worker and database say Done. The last answer to reach the customer still says Running. Predict which rack will change when you press **Next reply**. At 1,810 ms the check mark reaches the customer.

| Print shop design | Measured consequence |
|---|---|
| ID at upload start | Both first checks return 404 before a record exists. |
| ID on enqueue, worker disconnected | Both prints finish. The saved rows stay Queued. |
| ID at finish, worker connected | The first ticket arrives 1,395 ms after upload. The limit is 500 ms. |
| ID on enqueue, updates connected, 10 ms polls | 314 checks, 83 refused. Node.js refused 59 checks for ◆ and 24 for ●. |
| Same design at 1,200 ms | Six checks. ◆ learns about completion 1,080 ms later and ● learns 376 ms later. The limit is 600 ms. |
| Same design at 250 ms | 17 checks. Both clients see Done within 226 ms and neither has a refusal. |

**A second use for the same paper.** Carry the design into the late shift. Two payroll reports have different arrival times and processing times. The office wants proof of all three states for each report and allows five polls in total. Open **Receipts** at PostgreSQL and compare two ways to file each change.

| Interval | Filing | Polls | Stored receipts | Result |
|---|---|---:|---:|---|
| 250 ms | Append | 16 | 6 | The office can audit both jobs. The clients exceed the polling budget. |
| 1,200 ms | Replace | 5 | 2 | Both clients see completion in time. Only the final state of each job survives. |
| 1,200 ms | Append | 5 | 6 | Same five replies, full history. Both requirements pass. |

Select ◆ in the drawer. Node.js filed Queued at 298 ms. Celery filed Running at 317 ms and Done at 1,397 ms. The first poll missed that 19 ms window. Tap a receipt to replay the floor at its commit. The “Client missed this” stamp comes from comparing the stored version with the replies that actually arrived. It is a playback annotation. The client never sends an extra acknowledgement to the database.

**What the reviews changed.** A touch playtester solved both shifts and caught the completion check appearing after only the first. A separate teaching reviewer tried all 18 initial combinations of ticket timing, worker connection and polling interval. Following ● now shows its own outcome even when ◆ fails. Switching to Append after a completed run used to look like recovering deleted history. The drawer now labels this as a replay from the beginning. Every edit at a stop reruns the same workload up to that instant. Undo does the same.

The art reviewer compared the racks with the original RabbitMQ pickup on phone and desktop. A half-turned leaf could hide a status when paused. The cards now seat fully at review stops. The extra box at Celery became a punched ticket, and the phone controls clear the work area. Receipt tabs fan out behind the PostgreSQL faceplate. The customer rack turns on replies and the store rack turns on commits. The existing orthographic fiber carries pulses with a fixed 4 ms hop. The 250 ms file transfer depends on chunks, independent of cable length.

**Checks and limits.** Browser replays covered 1280 × 910 at DPR 1.25, 390 × 844 at 2.625, 360 × 640 at 1.25, 414 × 896 at 3 with reduced motion and 1440 × 980 at 2. They sampled physical pixel blocks on both racks during playback and after a paused resize, checked live captions, replay, Undo and drawer focus, and switched between both shifts. The five fibers were checked against the deck axes at 23 sizes. Earlier floors returned the same 47 ticket results across desktop and phone. The [replay check](../../tools/art/lunar/verify-status.mjs) passed on all five layouts. The sprite sheet matched its source renders. The full suite passed 2,221 tests across 185 files. The Svelte check and production build passed.

The shared upload service owns the clock, queue, worker slots and database work. The application specifies when to release the ID, where to write and how to poll. The two workloads and targets are data. The store tests use an unrelated inventory history including two changes at the same timestamp. The ledger retains job changes during a simulation. This slice assumes reliable handoff and equal indexed write costs. It leaves worker recovery, external audit guarantees, partial upload cleanup and the full Junior chapter for separate tests.

## The second purchase • 14 December

[Play level 7](http://127.0.0.1:5197/preview/pallet-yard?level=7) · [Watch the 22-second comparison](recordings/receipts.mp4) · [Held slip on phone](construction-images/yard-receipt-phone.png) · [Duplicate on desktop](construction-images/yard-receipt-double.png) · [Teaching script and sources](scripts/pallet-receipt.md)

**Hypothesis.** Seeing the same mark held by RabbitMQ and printed by PostgreSQL should help players distinguish a retried delivery from a second purchase by the same buyer.

Maya buys ◆ and ●. She earns one stamp for each. First run the starter and inspect ticket 1. **Show crash** stops at 128 ms. Move the ACK punch to the right of Write. The broker still has the diamond. It can try again at 201 ms.

Keep the blank die and choose **Finish**, ticket 2, then **Show lost ACK**. At 533 ms RabbitMQ holds a circle in its jaws and PostgreSQL has already printed one. Before watching the retry, predict what should happen to that circle. Finish again and choose **Show retry**. Swap dies while paused at 738 ms. Undo returns to the same instant with the previous die. Each edit replays the full workload from the beginning.

| ACK timing | Stamp die | Printed marks in order | Observed result |
|---|---|---|---|
| Before write | Blank, Buyer or Purchase | ● | 1/2. The first slip is gone when the worker crashes. |
| After write | Blank | ◆ ● ● | 1/2. The returning circle earns a second stamp. |
| After write | Buyer | ◆ | 1/2. The second purchase collides with ticket 1. |
| After write | Purchase | ◆ ● | 2/2. Both deliveries of the circle share one receipt. |

The deadline is 440 ms per purchase. In the passing run both purchases take two deliveries. Their rows commit at 301 and 491 ms and their replies take 339 and 399 ms. The second ACK arrives at 724 ms. The grader checks committed rows per ticket, confirmation and elapsed time. An exhausted but unconfirmed delivery fails even with a printed receipt.

**What the reviews changed.** The hands-on reviewer solved it on a phone but lost keyboard focus when closing the menu. Escape and selection now return to the die socket. Each die states what it matches. The teaching reviewer found that the Buyer die could show a lost ACK and zero stamps without explaining the collision. The replay now names ticket 1. Changing a die while watching the same retry was the strongest moment in that review.

The art review compared the single lift with the original RabbitMQ pickup. We restored the roller bed, seated the jaws in the front casting and rotated the press into the PostgreSQL wall. Each new slip rises behind the front lip. A conflict pushes the original paper down and releases it. A closer view uses the space normally reserved for a second pad. A fractional text height moved the floor off the expected grid at DPR 1.25. The canvas and controls now move together to an aligned origin. The browser check samples both housings in motion and again after pausing and resizing. The independent reviewer rechecked 37,384 edges at 1280 × 910 and found a single pixel grid on entry and after resizing.

**Reuse.** Both the worker lab and the yard resolve the same insert keys and use the indexed store's insert-if-absent operation. The original lab also stopped reporting a lost ACK after an early ACK had already arrived. The yard uses its usual engine clock, queue, disk service and fixed 4 ms fiber hops. The [tests](../../app/src/lib/pallet/__tests__/receipts.test.ts) include two readings from the same meter arriving out of order. Combining a delayed retry and weighted dispatch exposed a crash when the passed-over job had already left its arrival rack. The broker's eligible jobs now identify the waiting rival.

**Verification.** The [replay check](../../tools/art/lunar/verify-receipts.mjs) passed on desktop at 1280 × 910 (DPR 1.25), 1440 × 980 (2) and 1680 × 1050 (1.5), and on phones at 360 × 640 (1.25), 390 × 844 (2.625) and 414 × 896 (3, reduced motion). It checks the keyboard menu, crash, collision, duplicate, Undo, successful replay and the physical pixels of both machines. The 35 new poses matched their source renders. The full suite passed 2,207 tests across 182 files. The Svelte check and production build passed. The recording is a silent 22-second, 30 fps close-up. It checks the printed marks against each die caption.

**Limits.** This scene shows one retained slip at a time, two product marks and three visible receipt slots. It models one database effect. The earlier lab's malformed messages and quarantine stay in the lab. There is no evidence yet that first-time players can transfer the lesson to another backend. Ask one to predict what happens if Maya buys the same product twice, then retries the second purchase. A product key and a purchase key should now lead to different predictions.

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
| The second purchase | The broker releases the diamond too soon. Waiting alone can stamp the circle twice. | Wait for the write and use a purchase key, 2/2 |
| The claim ticket | A customer can hold an ID for a missing record, or keep seeing Queued after printing. | Enqueue before releasing the ID, route worker updates to the store, check every 250 ms. |
| The late shift | Both customers are happy with just the final rows. Earlier states disappear. | Append each change. Five reads, six stored receipts. |

These are agent playtests and reproducible simulation checks. They establish that the choices matter. Human enjoyment and interview transfer remain open. Ask a player to predict which shelf will hold the old edition before opening the ticket. If they can solve by cycling signs without that prediction, improve the visible cause of the miss.

## Scope

The shared engine owns time, broker contention, cache operations and row storage. The yard application interprets the tray, chooses its destination and orchestrates service and replies. Level data supplies orders, initial state, deadlines and offers. The experimental floor has fixed pads and a fixed route graph. It does not replace the campaign. The physical floor and worker lab both cover retry identity. Fanout is still a worker lab experiment.

## Browser replay

The browser run tried the starter and a repaired arrangement in each of the first seven levels. All 47 individual ticket reports matched across 1280 × 910 at DPR 1.25 and 390 × 844 at DPR 2.625. Pausing and resizing preserved the score. The fiber test checks four routes on 52 deck sizes and both connected routes at 14 single-warehouse sizes. All obey the campaign’s 24 by 14 projection.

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

Run these commands from `tools/art/lunar` with the workshop dependencies and Chromium installed. Omit `--verify` to rebuild the respective sprite sheet. The recorder needs FFmpeg with libx264 on the path and the local development server on port 5197. It generates the silent MP4s linked above. The linked playthrough captures the first six puzzles. Re-recording it now includes the seventh. The separate status reel covers level 8. The normal-speed capture uses an isolated browser context. If the dev server is busy rebuilding, run `--play-only` with `YARD_URL` pointing at a local preview of the production build.

```sh
node bake-pallet.mjs --verify
node bake-switch.mjs --verify
node bake-vault.mjs --verify
node bake-edge.mjs --verify
node bake-wheel.mjs --verify
node bake-receipts.mjs --verify
node verify-receipts.mjs
node bake-status.mjs --verify
node verify-status.mjs
node record-status.mjs
node record-status.mjs --intake
node record-yard.mjs --play
node record-yard.mjs --editor
node record-yard.mjs --dispatch
node record-yard.mjs --receipts
```

## New Grad kits · 14 December · mechanism pass

The [19-level review](new-grad-kits.md) and [36 measured comparisons](new-grad-kit-results.md) are the starting point for the next session. Open [New Grad kits](http://127.0.0.1:5197/preview/pallet-works?mode=kits) on the study server. Earlier Pallet Works, the original eight Yard studies, the construction comparison and the campaign remain separate. Animation work is paused.

**Question.** Does the same physical inspection support an honest failure and an explainable fix in every introductory chapter? Test the first wrong tray, the changed workload and the outcome of keeping the old design. A receipt on a save, a row before assembly and the final delivery can differ.

**Evidence.** Separate agents played the course, reviewed teaching and tried to win with flawed designs. The final browser exercise used isolated Chromium contexts on desktop and touch. It clicked through every starter and solution and tested all 15 compatible carryovers. An exhaustive simulator sweep covered 19,181 settings combinations across the 36 goals. Reference measurements for the earlier 88 goals were unchanged. Replaying the interrupted pair also caught two orders at the same final time competing for focus. Stepping now restores the correct contents for each event.

**Remaining question.** Guestbook is still the least convincing test of whether a part teaches something. A second host trying to clone the same overnight kit could expose which storage is actually shared. Keep the first single-host promise available for comparison. Prioritize testing that difference or a blind transfer before adding additional controls. Preserve the scope of the New Grad study.

## 14 December · New Grad 1–3 revisited

Use [the paired measurements](new-grad-kit-results.md#replay-the-first-three-lessons) to reproduce the comparison. The challenge was to make the earlier design break for a reason a player could inspect on the next tray. The 36 goals remain in course order. The second host is an optional transfer in chapter 3. The earlier Works course still has the previous launch and burst constraints.

- **First server.** The hands-on player and teaching reviewer both found two controls named Store on Node.js. The cable now reads DB link. At 360 × 720 the tester found the write action unambiguous. Echo, actual commit, blocked return and successful clones still have separate receipts.
- **Catalog launch.** A budget makes the extra lanes a tradeoff. The old four-lane burst could serve everyone with no pool. With two affordable lanes the last query now takes 48 ms under contention. Moving part of the queue outside PostgreSQL reduces that to 32 ms and returns all 20 kits by 341 ms. The reviewer caught two misleading clues. The busy count belongs to admission, even when the lane opens much later. A player can now trace the 300 ms disk wait on the first failure. The first late shipment and the longest wait belong to different customers.
- **Guestbook.** The teaching reviewer reproduced an unintended shared file by running two app instances on the previous engine. Both requests went to host A's disk. Separate local stores now commit independently. One-host SQLite succeeds in 45 ms per trip. Two hosts return a matching save and an obsolete delivery in the same 45 ms each. A shared route takes 53 ms each and ships the nozzle. Renting the machine alone still ships fins. The phone tester tried every arrangement and returned to a winning one-host build. A follow-up removed the named solution from the opening and let either host edit the shared application setting.

Separate agents used isolated browser contexts on the study server. The reviewer checked all 64 exposed settings across these five loads at seeds 7143 and 79. The automated exercise used 7143 on desktop and touch, including the extra shift, the return to one host, and every main course goal. On a fresh 390 × 844 touch viewport the tester changed the setting on B and observed both hosts change. Undo restored stale fins even with PostgreSQL rented. The directory regression exercises both write directions on two seeds. The optional shift is a deliberately small prediction exercise. Its four arrangements cannot establish whether a human understands why a second host changes the result.

**Verification.** All 2,579 tests passed, including engine rules, profile boundaries and simulation profiles. Svelte reported no diagnostics and the production build passed. The browser rechecked 36 kit goals and the extra shift at both sizes. Only the two Catalog launch measurements changed among the main goals. Both viewports completed all 88 earlier Works goals and the earlier desktop scores matched the saved baseline byte for byte.

**Next review.** Follow the chapter 4–6 transition. Check whether a player can tell which tank came from the row, which came from the master, and which was copied earlier. Keep the same saved edit and inspect a real stale and fresh return. Make further changes only for an observed mismatch or an uninformative decision.

## 14 December · New Grad 4–6 revisited

Start with [the paired runs](new-grad-kit-results.md#follow-one-component-through-chapters-46). Two agents played the seven goals independently, one concentrating on touch controls and one on the lesson. We asked them to explain a wrong delivery, try another build, and check whether the same order showed the effect of the change. Both returned for a second pass.

- **Publishing platform.** The phone player got 16/32 with a perfect list service and sixteen empty tank slots. The previous total hid that distinction. The result now splits kits from lists. The reviewer also found that every blueprint pointed to the same tank and the save ignored Embed. The new rows use three distinct tags. Inspect a stored reference, a complete embedded tank and the cost of fetching the same tank again. A separate 64-order stress run measured 58 timely deliveries with the best layout and a final list at 216 ms. Keep the current goal scoped to a burst.
- **Expanding catalog.** A correct reference used to appear as a missing tank before assembly. Stored row now shows just what was saved. A recall changes 100 of 150 models. Kit 149 needs the replacement while kit 148 still needs its original tank. Both a reference and an embedded copy checked against the master can deliver six correct kits. The first takes one write and the second takes 101. The new result opens the first read after the edit. The player can compare a stale copy with the fresh part actually delivered, even after a win.
- **Morning edition.** The earlier default protected the writer automatically. Trying the public route also made multiple visitors late. With the revised demand a fresh save receipt follows ordinary reads until the player gives it a separate route. The same seven trips succeed on both runs. The eighth returns fins or a nozzle in exactly 53 ms. The reviewer checked the adjacent visitors and saw the replica catch up later. A player who already separated those reads can still carry that choice forward.

The course supplies the tags, records and timing. Shared storage and query operations handle matching, copy updates and lookup costs. The shared packet route accepts an optional override for a read with a receipt. The inspector follows a measured delivery. These examples assume the system knows which copies need updating. They omit the cost of maintaining that dependency list. Agent play and exhaustive settings checks cannot establish how readily a new human player will infer the rule.

**Verification.** The teaching review covered 644 settings across these seven goals at seeds 7143 and 4919. The browser replayed 36 starters and solutions and all 15 compatible transfers on desktop and touch. Only the two Morning edition goals changed their measured results in the saved comparison. Across 19,181 configurations, 233 passed and none of the passing traces showed an incomplete slip. All 88 earlier Works goals passed at both sizes and the saved desktop scores matched byte for byte. All 2,583 tests in 203 files passed, including the engine boundary and simulation profile checks. Svelte reported zero errors and warnings. The production build passed.

**Next review.** In chapters 7–9, follow a saved address through replacement, compare a working code with its visibility in a list at confirmation, then inspect which stamped parts were fetched and discarded. Check whether the player can predict when waiting helps and when the right copy or lookup is missing.

## 14 December · New Grad 7–10 revisited

See [the paired runs](new-grad-kit-results.md#follow-the-address-through-chapters-710). What can a machine learn from a pallet before it has done any work? Two independent players found the same problem on both a phone and a desktop. A saved URL silently used the expected answer to pick an edition. A new search arrived with ten solved IDs in the tray.

The shared request slip now carries an operation, object, address, dispatch time and any incoming parts or filter stamps. The first ten chapters use this inspection. A directed package read arrives empty. A write brings real cargo. Blueprint searches carry only their predicates. The result still checks the full expected bag of parts, including revisions. The slip records the request the application uses. It does not replace the different execution models or install a general programmable Node.js platform.

- **Festival poster.** Changing a grader expectation used to change which scan hit the edge. An explicit ticket now selects the same address at both machines. A separate simulator test uses an office directory with a missing revision. That test also exposed incoming reads overwriting the initial record during setup. The warehouse now owns its initial contents. The player can see a purge that found nothing at /1/v2 and a hit at /1/v1. A separate timing probe saw v1 just before the 204 ms purge and v2 on a probe at that instant. The museum retains the previous two-read budget so that a correct bypass still has a visible cost. This is a single-edge reduction of the original two-location lesson.
- **Short links.** The tester could see the final listing but had to find the corresponding earlier receipt. Both are now pinned to the first code for comparison. The list shown at 35 ms stays intact even after the index updates at 80 ms. Removing the index leaves no list to catch up.
- **Unexpected query.** Both players spotted the ten ID giveaway. The two query stamps now arrive before any IDs. The result labels the plan actually used. The fourth late intersection spent 138 ms waiting with zero discarded records. The phone exercise verified a two-tray result and a return to the two filter stamps.
- **Sharding.** Two filters reading 2/4 could disagree. Their actual family names now appear on Node.js in write then read order. An empty read keeps its routing stamp. The test deliberately sent one family back to the wrong store and inspected the original save.

**Verification.** The teaching reviewer checked 560 configurations at seeds 7143 and 4919. Both reviewers returned after the first changes. Automated browser coverage includes the final stamp labels and empty read pallets in the earlier chapters. All 36 starts and successful examples and all 15 compatible transfers ran at both sizes. The museum budget changed the winning combinations from 233 to 231 of 19,181. No other goal's stored measurements changed. Both viewports replayed 88 earlier Works goals with a byte-identical baseline on desktop. All 2,589 tests passed, Svelte reported no diagnostics, and the production build completed. These checks establish the mechanics. They do not measure unaided human discovery.

## 14 December · New Grad 11–13 revisited

See [the paired runs](new-grad-kit-results.md#follow-a-job-through-chapters-1113). A touch tester and a teaching reviewer independently followed a job from the incoming pallet to the receipt and replayed the revised boards.

- **Dispatch.** On a win the previous selection emphasized a late tank. It now lands on nozzle 15, just in time at 6 s, with a note about the six late jobs. Following the adjacent tank on the other worker exposes both quotas. All designs process the same 18 orders.
- **Fulfillment.** The reservation used the expected answer to pick stock. It now consumes the part on the reservation tag even if the expected answer is wrong. An early clone used to show the desired revision on the incoming tray. It now arrives empty. The largest mismatch was in the restart exercise. A tank under **Delivery** implied a partial shipment had left, but both orders were still waiting. One player also clicked the restart and saw an unrelated earlier delivery. **Incoming**, **Ledger**, **Held** and the actual shipment now preserve distinct observations. A later payment can update the ledger for an already released box. It cannot repair that shipment. For an exercise with real status requests see [The claim ticket](backend-construction-study.md#the-strongest-result).
- **Reading list.** The first test revealed an easy way around the tradeoff. A fully prepared kit wins the rush, and a redundant cone lookup still passes despite 24 duplicate responses. In the optional extra shift we kept the workload fixed and added a budget. The phone player first moved the solar array to pickup. It cost 48 updates. Switching to fins cost 32 with the same 178 ms final response. The choice of which part to fetch now depends on the edits. All six have equal reach, so this does not test uneven subscriber counts.

The application records the observed box and receipt state. Storage, dispatch, timing and copy costs still come from the same services. The extra shift is a grading change. The paired traces match when the same filters are installed.

**Verification.** The teaching reviewer exercised 24,601 configurations including the extra shift at seeds 7143 and 4919. Three extra-shift builds passed. The browser verified the shift and its return to the original load, all 36 paired goals, 15 transfers and all 88 earlier Works goals on desktop and touch. Both sets of main measurements matched the prior files byte for byte. Across the 19,181 main settings, 231 passed. No passing shipment was incomplete. All 2,592 tests passed, including engine rules, profile boundaries and simulation profiles. Svelte reported no diagnostics and the build passed.

**Next review.** Follow chapters 14–19 in order. Concentrate on how a request identifies a protected record, how a player can distinguish a refusal from a missing route, and which commitments survive the last seat race. Check the difference between adding capacity on one host and using another.

## 14 December · New Grad 14–19 revisited

See [the paired runs](new-grad-kit-results.md#follow-the-decision-through-chapters-1419). The phone player and teaching reviewer independently tried all eleven goals and returned to the changed controls. Both found that a private read or declined edit appeared to ask for nothing.

- **Public market.** All four guest reads now carry the requested plan and the caller. A loaded edit stays visible when refused. Inspect the owner at the read and commit and the next clone to see which version became public.
- **Viral blog.** A win used to select the third lookup, a hit shared by both policies. The fifth now reveals what Redis still had when the visitor arrived. Changing just that visitor reverses the preferred policy. Expiry, eviction and purge are observed separately.
- **Byline.** Both players could recover from the stale copy by consulting the master. Confirming in 3 ms and serving ten correct orders can cost one or 74 writes. The earlier representation still exposes that choice.
- **Night.** Routing both plans to an unplugged B gave zero opening deliveries but all twenty later cones came from A. The same sorter now chooses a real destination in both phases. A connected wrong destination sends a nozzle. The reports and edit verification use the stock desk. A tight gate now selects a real refusal at 1,008 ms. The previously selected late-wave cone was on time and hid the admission failure.
- **Premiere.** A player can follow film 2 to the failed public intake, inspect a complete local encode on B and distinguish it from arrival at S3. The split build needs the second active output. Extra slots on A can use its existing link. Neither design here tests application host failure.
- **Last seat.** The hold arrives empty, the pickup brings the offered capsule and the database observation preserves the previous claim. The phone tester recovered from a 7/8 build by comparing Bo's valid West request with his prior East reservation.

**Verification.** All 1,508 main arrangements and the 36 new cache arrangements were checked with two seed inputs. The claim engine uses a fixed race. The revised request and row observations stayed the same when only grading expectations changed. All 96 inspected reference slips on the permission, counter and seat boards carry their actual request. The simulator now checks incoming slips across all 36 goals. The browser replayed all goals, 15 compatible transfers and three extra shifts at 1280 × 910 and 390 × 844, plus all 88 earlier Works goals. The recorded starter, successful and carry measurements and sweep counts matched the prior files. Some unsuccessful counter routes now correctly fail more than one promise. All 2,600 tests passed, including engine and profile boundaries. Svelte reported no diagnostics and the production build passed.

**Remaining question.** The two Node.js counters are specialized. The FFmpeg slots can share work but have a fixed function. The course can now distinguish a missing service from excess wait. Can the player build both behaviors by deciding what each CPU runs and where it lives?

## 14 December · Placing a module on a CPU

[Play the two shifts](new-grad-kits.md#nodejs-as-a-platform) · [See the results](new-grad-kit-results.md#where-should-the-next-cpu-go) · [Inspect the host](../../app/src/lib/game/resources/module-host.ts) · [Inspect the application](../../app/src/lib/pallet/works/modules.ts)

The touch player started without a solution. They routed packages to both machines, lost two deliveries to a healthy host without an Assembler, installed a second worker there, then had to free a CPU on the original host. That sequence produced three different failures. The tester could reproduce both mirrored placements and undo back to the over-budget one. This is encouraging evidence for the decisions. It is one agent playthrough, and human enjoyment is still unmeasured.

The teaching reviewer independently counted 729 arrangements per workload on seeds 7143 and 4919. The first eight winning arrangements all split assembly. Removing the deadline did not change the winners. They proposed changing one arrival during maintenance. On this second playable load only six placements win at 80 ms, versus 24 at 1,000 ms. The first four package orders now justify the second worker and both concentrated and distributed designs can meet the maintenance promise. The two loads run the same operations, service costs and incident times.

**What changed on replay**

- An empty search used to look like a blocked one. A missing host or operation must now fail even if the requested set is empty. A real Filter can return zero matches successfully. The test also removes one directory record to check that assembly needs actual matching data.
- A synthetic maintenance interruption at 10 ms exposed work still charged after recovery. Reservations now end at interruption. A new arrival at 20 ms returns at 68 ms with no inherited wait. The two main rosters schedule maintenance between bursts.
- At 324 ms a selection said package 2 while the tray still showed package 1 from 80 ms. The phone reviewer confirmed that the gateway, queue and processing observations now follow their own order for both the X/Y searches and the maintenance order. The local rows show which models have the selected stamp. The last search displays the missing model IDs.
- Leaving the module bench originally lost the regular build on the next goal. Advancing now restores the appropriate prior build when the controls match. A direct button links the two module workloads. The desktop and phone routes both restored the correct saved arrangement within the session. These benches do not write to campaign progress.

**Final check.** The browser exercised all 36 starters and successful examples, all 15 compatible main transfers and the five extra shifts on desktop and touch. The direct jump from Three CPUs to The late search preserved the split placement on both viewports. The 19,181 main arrangements still produced 231 wins with no incomplete passing slips. The earlier 88 Works goals cleared at both sizes. Their saved desktop results and the main kit measurements matched the preceding files byte for byte. All 2,611 tests in 205 files passed. Svelte reported zero errors and warnings. The production build passed.

**Conclusion.** Retain the small set of request types and let the player spend CPU slots on real operations. The same burst and budget support different placements when a single order changes. The next question needs human play. Can a player predict which job must stay available and move a worker without copying a solution? Art, further campaign ports and arbitrary program construction remain outside this pass.
