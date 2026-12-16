# The v0.3 campaign

Choose **Play campaign** on the title screen or [open the floor](http://localhost:5173/campaign). The opening order is a nozzle replacement. One loaded pallet arrives at 0 ms. Empty ones follow at 75 and 140 ms. The crew needs a receipt and two copies of the revised kit. Each has its own 80 ms deadline.

## Guided practice

Choose **Play Tutorial** on the title screen or **Chapters → Tutorial** from the campaign. [Open the workshop tutorial](http://localhost:5173/tutorial) and follow the hint next to each control. Select the hint itself to bring the control into view. Use **Lessons** to jump to any topic. On a short phone screen, an arrow shows when the control needs scrolling.

[Watch the opening lesson](recordings/build-and-wire.mp4). At 6 seconds the illuminated corners mark compatible fiber ends. At 11 seconds the highlight moves from the Node.js foundation to a single bay. Store saves the kit but the two empty pallets return empty. Select Node.js again and fit Clone on the right. The second run delivers all three orders. The campaign uses these same machines, deadlines and grading. Practice stores its own layouts and clears under `moon-rocket-tutorial-v1`.

| Lessons | What to try |
| --- | --- |
| 1–6 | Wire the crane to Node.js, save and clone, locate a queue, spread workers, route stamped parts, stack copies and connect an assembler. Compare a taller host with a second host during maintenance. |
| 7–11 | Change RabbitMQ pickup order, split replica reads, reuse a cached copy, choose an index or a join and move assembly between writes and reads. |
| 12–16 | Poll a job by its ID, recognize a retry, resume a log, schedule parcels and match work to an eligible host. |
| 17–19 | Put readers side by side, reverse the order of access checks and reuse, then budget for a rental that takes time to boot. |

[New Grad and Junior playtest](workshop-early-playtest.md) · [Senior and Staff playtest](workshop-advanced-playtest.md). These comparisons use known builds. The [tutorial check](../../tools/art/lunar/verify-tutorial.mjs) follows highlighted actions without loading a solution. This construction pass covers desktop. Most comparisons use **Finish**. Motion observations cover selected runs at 1×.

## Playing the floor

- Choose a building in the bottom tray. Move its outline to an open spot in its construction area and click to place it. With the outline focused, use the arrow keys and Enter. Escape cancels. A later puzzle can start with routine equipment already installed.
- Choose **Fiber** and click two installed machines in either order. The second click commits the preview. You can also drag between machines. Each hop in the opener takes 4 ms regardless of cable length.
- Choose **Remove** and click a marked building or the small diamond on a cable. Removing a building also takes out its leads and local equipment. **Undo** restores them together.
- Select Node.js to open its module tray. On the opening platform, fit Store beside the loaded pallet and Clone beside the empty one. Drag a part onto the machine or tap the part and the bay in either order. With focus on the machine, a number key picks the matching part. Tap the shared front gate to block or restore replies. A machine can store a part even when the reply never reaches the crew.
- Adjust a lane with **−** and **+**. At [Dispatch](http://localhost:5173/campaign?chapter=dispatch), each part under RabbitMQ is one turn in the repeating pickup order. Tap it to exchange the tank and nozzle. The split red band marks urgent jobs. Routine jobs have a solid teal band.
- Use **Run** to follow the work or **Finish** to see the outcome. Use the magnifier to compare the order, the delivery and, when available, the stored input. Tap the pallet or press Escape to return. The floor marks the missed delivery. For more detail after a miss, open **Show settings → Trace**.
- Tap a machine for its other sockets. **How it works** explains the selected control. **Alt** or the layers button shows fitted settings.
- Tap the crosshair to see every target. At the end, each square beside the goal represents one check. Pause or finish to step through boxes and read receipts. Open **Review run** or **Why it worked** in the goal card to compare the last two builds.
- Continue from the same board after a reload. **Starter** only resets the current layout and **Undo** restores it. On the same equipment, the next goal inherits the last placement unless you already tried that goal. The browser stores progress under `moon-rocket-campaign-v1`. When storage is blocked, play continues in the current tab.

| Rank | Chapters | Goals | A decision to observe |
| --- | ---: | ---: | --- |
| New Grad | 19 | 36 | Does the writer see the latest kit when other reads come from a replica? |
| Junior | 25 | 52 | Should popular parts be copied to every box before pickup or assembled when requested? |
| Senior | 6 | 15 | Can the encoders finish every acknowledged package before closing while the site keeps serving reads? |
| Staff | 6 | 13 | Which checkpoints survive a crash, and when can the crew observe that recovery? |

Complete the 116 required goals in any order. **Chapters** can return to the first unfinished one. Optional shifts and practice labs do not increase this count. For the previous newspaper lesson, open **Scenarios → New Grad → Your first web server** or [go directly to it](http://localhost:5173/tutorial/news).

## How much text belongs on the floor?

[Desktop at 1×](art/workshop-desktop.png) · [Phone at 1×](art/workshop-phone.png) · [Landing day after Finish](art/workshop-miss.png)

The campaign uses the v0.2 orbital backdrop and deck tiles. The upper left card shows one promise. Tap **−** to fold it until the result arrives. In chapters with four or more goals, tap the goal count to switch. The bottom controls leave the floor clear for editing. Hover, focus or select a part to see what it does. The menu at the lower left opens Chapters, progress, previous builds and the way back to the title screen.

On [Landing day](http://localhost:5173/campaign?chapter=celebrity&goal=2), finish the starter. Three checks pass and the delivery deadline fails. **Trace** rewinds from 6,000 ms to 1,088 ms. The highlighted crew and “Crew 3 · 88 ms late” stay visible. Open the receipt to see that all ten launches arrived and the request took 288 ms in total. A missing launch calls for a different repair.

| Board and state | Original study | Previous pass | Compact controls |
| --- | ---: | ---: | ---: |
| The new nozzle, before Run | 50 | 27 | 16 |
| Landing day, starter failure | 73 | 41 | 35 |
| The final countdown, starter failure | 62 | 30 | 28 |

The first two counts are from the earlier study against `587eb65`. The last column counts visible words with letters on a fresh 1366 × 768 campaign screen. It includes offscreen controls reachable by scrolling and excludes hidden hints, icon descriptions and numbers alone. Most remaining words in the harder levels identify a setting or explain a failed promise. Test with a new player whether the magnifier is discoverable and whether they can identify the cause of a late reply from the floor.

[The workshop test](../../tools/art/lunar/verify-workshop.mjs) checks a broken and repaired opener, folding the goal, escaping the packet view and resizing mid-build. On short phones the floor scrolls above the dock. A 390 × 844 phone at 2.625 device pixels per CSS pixel fits the six-machine launch board before the result opens. The result takes extra room. Scroll the board to reach the bottom machine or fold the card.

## Reading the floor at 1×

[Watch the 16-second comparison](recordings/pace-comparison.mp4). Both sides start together with the same winning build. Watch the first six seconds of **The new nozzle**, then the first ten seconds of **Landing day**. In the opener, follow the loaded pallet to PostgreSQL and the acknowledgement back to the launch dock. On Landing day, follow a receipt through RabbitMQ and Celery into the crew boxes before the first crew arrives.

The original replay fit most runs into 8.5 seconds. A 4 ms fiber crossing in a six-second workload took 5.7 ms on screen. At 60 Hz, the crossing could fall entirely between frames. The revised 1× gives a complete opening crossing about 320 ms. The individual machines still share the same playhead.

| Winning build | Simulated duration | Previous first full hop on screen | Revised first full hop | Revised run at 1× |
| --- | ---: | ---: | ---: | ---: |
| The new nozzle | 228 ms | 149 ms | 320 ms | 18.24 s |
| Edge CDN, goal 2 | 357 ms | 96 ms | 320 ms | 24 s |
| Landing day | 6 s | 5.7 ms | 320 ms | 24 s |
| Video site, goal 6 | 30 s | 1.1 ms | 320 ms | 24 s |

The opener runs at a steady pace. The first crossing of each route, short pickups and replica writes get a closer look when needed. **»** beside the simulated time means the replay is moving faster between those detailed stretches. Compare latency using the printed milliseconds. A fading trace shows where a fast burst just went. Simultaneous requests stay simultaneous, so pause and use the arrows beside the ticket to step between deliveries. The tray selector inside the magnified view shows more items in the same delivery. Changing playback speed scales the same sequence. **Finish** still jumps straight to the outcome. Calendar boards retain 250 ms per simulated day.

The [pacing test](../../app/src/lib/pallet/works/__tests__/replay-pace.test.ts) exercises a starter and a passing design for each of 116 goals. Of the 210 non-calendar runs, 198 have a full crossing. The shortest first crossing plays for 320 ms. Eleven runs have only instantaneous transfers and the opening starter has no cable. The average non-calendar replay lasts 20.9 seconds, with a ceiling of 24 seconds at 1×. A useful human playtest is whether a new player can point to the first write, the acknowledgement and a subsequent clone without pausing.

### Following one carton

[Watch the close-ups at 1×](recordings/machine-handoffs.mp4). Each cut moves the camera to another machine. The writer and replica shots overlap in time to show both ends. As on Celery, look for the lip hiding part of the load on the way in and on the way out.

| Clip time | What to follow |
| --- | --- |
| 0–5 s | Store accepts the sealed carton. The PostgreSQL fork lifts it through a hollow carriage. The upper shelf leaves the revision seal visible. The largest observed rise across the first two sampled frames fell from 18 to 9 art pixels on Store and from 23 to 9 on the returning Clone. |
| 5–7 s | Watch the second kit at the launch dock. At 65 simulated ms it previously appeared in a single frame. The lift now carries it through nine frames. |
| 7–13 s | The PostgreSQL dispatch jaw raises one copy at a time. At about 8 seconds the sprung shoe rises two pixels past its stop and settles with the carton. The second commit at 110 simulated ms leaves the first carton in place. The jaw clears as the fiber lights at 125 ms. |
| 13–15 s | At the replica, follow the copy onto the shelf and the empty carriage back. Applying the change still takes 129–132 simulated ms. Replay shows the full stroke in 36 frames, up from seven. |
| 15–20 s | A loaded pallet rises from the CDN socket to fill the shelf. On the next hit an empty pallet rises, takes a duplicate and descends. The original stays put. |

On desktop, the first 1 ms lookup and fill each get about 19 frames. The fill uses its real port reservation and the shelf changes on commit. Rapid runs of the same key, slot and revision can share a repeating stroke. In **One busy blueprint** the journal keeps all 80 hits in the first burst from 858 to 937 ms and all 80 returns from 867 to 946 ms.

In [Two owners](http://localhost:5173/campaign?chapter=sharding) the Filter and Router keep the original handoff time. Both orientations lower the carton through four or more clipped positions before it leaves at 9 ms.

Reproduce the close-ups with `node tools/art/lunar/record-pace.mjs handoffs`. The [machine tests](../../app/src/lib/pallet/works/__tests__/handoffs.test.ts) check rewind, overlapping commits and stock publication. The [platform tests](../../app/src/lib/pallet/works/__tests__/chamber-lift.test.ts) sample both diagonals at the recorder cadence.

## Which copy left the shelf?

[Watch Redis at 1×](recordings/redis-revision.mp4) or play [One busy blueprint](http://localhost:5173/campaign?chapter=viral-link&goal=2). Leave the four index buckets in place. Both crowds ask for blueprint 61. The maker changes its cone between the crowds.

| ID shelf | Current reads within 200 ms | What to trace |
| --- | ---: | --- |
| Bypass | 124/162 | The request sent at 911 ms spends 183 ms waiting on shard 1. It arrives 3 ms late. All those reads still have the same owner. |
| Connect and Keep | 81/162 | The first reply to the second crowd arrives in 17 ms, carrying the old cone. Redis still holds v1. |
| Connect and Evict | 162/162 | The eviction commits at 1,445 ms. The claw takes the old carton off the rack and swings it into the side jaws. The next lookup goes to PostgreSQL. The fresh carton reaches Redis at 1,821 ms and commits at 1,822 ms. |

The recording skips the quiet gap between the first crowd and the edit. Watch the seal on the replacement. The cold read takes 30 ms. **Inspect return** shows the next crew reusing v2 in 17 ms. **Longest wait** can lead to a different request anywhere in that run.

Where signals cross, cream requests and cyan replies travel on separate strands in the same jacket. The four simulated milliseconds per hop stay fixed. The two exposed pockets show recently handled records. During a burst the claw demonstrates representative pickups while the journal retains the individual results. Expiry can clear a pocket without another visit. An explicit eviction moves a carton only if that copy was visible.

### Who checks a cached answer?

[Play Access revoked](http://localhost:5173/campaign?chapter=knowledge-assistant&goal=2) or [watch the three moves at 1×](recordings/access-check.mp4). Connect Redis, Kafka and Elasticsearch, evict edited copies and resume the index reader from its bookmark. Keep the eight-second expiry. Change only the positions of the two tools on Node.js.

| Placement | What happens to the private draft | Correct outcomes |
| --- | --- | --- |
| Clone ahead of Filter | A hit returns at the first tool. Only a miss reaches Filter. | 10/12 |
| Side by side | The saved answer has its own path around Filter. | 10/12 |
| Members Filter ahead of Clone | The contacts stop the request before it reaches Redis. Either rear bay works. | 12/12 |
| Members Filter alone | Every allowed answer needs generation. The 4,000 tokens exceed the 2,800 budget. | 12/12 |

At 0 seconds the clip follows an allowed lookup. At 5 seconds a private hit slips through Clone. At 11 seconds the reversed tools stop the same request. Reproduce it with `node tools/art/lunar/record-pace.mjs access`.

Pause on **Fin draft** at 3,215 ms. Each trip between the crew and Node.js takes 4 ms. Each tool that handles the request takes 20 ms. A round trip to Redis takes 12 ms and frees the CPU while the request is away.

| First tool | Follow the tray | Crew receives |
| --- | --- | --- |
| Clone, 8 s expiry | Clone finishes at 3,239 ms. Redis returns a copy at 3,251 ms. Filter stays idle. | Private draft at 3,255 ms, 40 ms after dispatch |
| Clone, 2 s expiry | The copy expired. When the miss comes back at 3,251 ms, Filter starts checking membership. | Refusal at 3,275 ms, after 60 ms |
| Members Filter, 8 s expiry | Filter stops the request at 3,239 ms. Neither Clone nor Redis runs. | Refusal at 3,243 ms, after 28 ms |

Shortening the expiry hides this particular leak but spends 4,000 tokens. Try the next public request with Filter first. The nozzle clears Filter at 3,331 ms and crosses the joint into Clone. At 1×, each tool now has 1.6 seconds on screen for its 20 ms of work. Compare that handoff with the preceding refusal, when Clone stays idle. In separate bays a miss returns through the inlet and a hit still skips Filter.

Follow the three red plates to Redis and the moving lens to Elasticsearch. The cache claw still uses the same shelf anchors as the CDN. An old citation can come from either the saved answer or the index. A generated answer enters Redis only on completion. Two overlapping misses both cost tokens. Evicting an edited key also keeps an older, unfinished generation from putting it back.

## The crane and its staging rack

[Watch the modem at 1×](recordings/modem-dock.mp4). The crane carries two strands over the west edge. Follow the green glint toward the drum as a call starts and the blue one out when a reply lands. The length of the boom and the sweep of its head never change the simulated arrival time. The four native booms share the original crane model and camera.

The lift holds the incoming kit before dispatch. Its three side pockets keep the oldest outstanding request slips visible until the matching replies arrive. They can clear out of order. In the first scene the save clears at 53 ms and the printer issues a receipt. The read that starts at 75 ms gets a copy at 128 ms. In the second scene, starting at 13 seconds, several crews call at once. The pockets show a sample of the recorded calls. They impose no limit on concurrency. Rebuild the clip with `node tools/art/lunar/record-pace.mjs modem`.

### Which receipts survive a disconnect?

[The same cone twice](http://localhost:5173/campaign?chapter=indexes&goal=2) gives Kafka two distinct receipts for the same cone revision. The two paper slots on the reel show those original entries. Replaying either one lifts the slip and puts it back. Changing retention or the saved offset changes what the reader can fetch. The cables stay in place when the reader has nothing to fetch.

| Run with a saved offset | Observe at reconnect | Customer result |
| --- | --- | --- |
| 8 s retention | Both papers disappear. Neither reaches the reader. | The cone is missing. |
| 20 s, every event | The reader takes two copies and the second waits behind the first. | The cone returns, but two writes exceed the limit of one. |
| 20 s, if changed | Both receipts still arrive. Search finds the revision on the second check. | One write and the correct cone. |

In [A changed nozzle](http://localhost:5173/campaign?chapter=indexes&goal=1), expiring the first receipt is safe because the index already stored its revision. Jumping to the tail misses the later edit. Both exercises have two receipts. A longer stream would need a moving window on the reel.

## The PostgreSQL lift

[Watch the vault at 1×](recordings/postgres-vault.mp4). The elephant’s trunk drives the winch. Its left ear opens as the rack takes a write or applies a replicated copy. Its right ear opens for a successful read. A missing record leaves the lift parked.

[Compare one, two and four lanes at 1×](recordings/postgres-lanes.mp4) on [Twelve different kits](http://localhost:5173/campaign?chapter=catalog). Each shot follows the first six seconds of the same workload. The front lift handles the first lane. A second lane opens a drawer in the service wall. Four lanes fill all three hatches. A pale blue lip marks a read. Its tray returns with a copy when the record exists.

| Lanes | Watch during the first 60 ms | On time | Lease |
| --- | --- | ---: | ---: |
| 1 | The orange order waits outside until the turquoise copy leaves the rack. | 3/12 | 11 cr |
| 2 | The side drawer takes orange at 28 ms. Turquoise finishes at 45 ms and the front takes violet. Orange stays in the drawer until 60 ms. | 12/12 | 14 cr |
| 4 | Arrivals are 15 ms apart, so at most three of these 32 ms reads overlap. The idle capacity still costs rent. | 12/12 | 20 cr |

Try [Twenty empty trays](http://localhost:5173/campaign?chapter=catalog&goal=2) with two lanes and one open connection. Only one drive can work at a time. Raise the connection limit and watch where the waiting trays collect. Node.js shows up to three waiting requests. A loaded write brings a carton, and a read carries its stamp on an empty pallet.

## A copy, a save receipt and a job ID

[Follow the three trips at 1×](recordings/save-and-clone.mp4) on [The new nozzle](http://localhost:5173/campaign?chapter=first-server). The blue tray belongs to Clone. The lit lead on the platform tells you which tool is replying. The moving pulse on the long fiber carries that reply.

| Simulated time | What to watch |
| --- | --- |
| 0–53 ms | The launch dock releases the loaded kit. Store lowers it. PostgreSQL commits at 45 ms. A paper receipt reaches the dock at 53 ms. |
| 79–84 ms | Clone lowers the left head to scan the empty request. Both wells and the blue tray stay empty. |
| 88–124 ms | PostgreSQL serves the lookup until 120 ms. The reply takes 4 ms to reach Node.js. |
| 124–128 ms | The right head moves and a single sealed copy sits on the blue tray. The two parts reach the dock at 128 ms. The second copy arrives at 193 ms. |

[Compare the packet handoffs](recordings/packet-loss.mp4). Cut the PostgreSQL cable. At 9 ms the loaded request reaches the Store outlet and breaks apart. No write reaches the database, so the score falls from 3/3 to 0/3. The second shot shows the intake of an offline PostgreSQL host in Breaking news.

At 3 seconds, watch the counter over Node.js A in [Launch window](http://localhost:5173/campaign?chapter=app-outages&goal=2). Twelve requests arrive 10 simulated ms apart. Pause at 40 ms to see five losses or at 110 ms to see all twelve. A new loss at the same contact keeps the count visible for another 1.2 seconds at 1×. Each outlet has its own count.

At 6 seconds the view switches to [Fetch the edition](http://localhost:5173/campaign?chapter=second-region&goal=3). At 10,000 simulated ms, one cut catches seven packets. The other catches 18 calls and one reply. Both broken ends flash, with one total for the fiber. A refusal, an old copy or a late delivery alone never adds to the count.

In the last two shots, the repaired first build sends the same request to a live warehouse. It arrives at 13 ms and commits at 45 ms. The receipt reaches the dock at 53 ms.

Alternatively replace Store with Echo and keep the link. The reads now bring back the old edition. Compare the parts inside the magnifier. The printer, optical heads and tray all follow the recorded trip on rewind.

[Four judges](http://localhost:5173/campaign?chapter=upload-intake&goal=2) and [the agent platform](http://localhost:5173/campaign?chapter=agent-platform&goal=2) use the same numbered paper. The request carries an ID. The lookup supplies the state. A stale reply stays in the same slot so the player can compare it with the expected state.

- With Enqueued, steady 500 ms checks and the Celery → PostgreSQL link disconnected, all eight previews finish locally and zero results reach all judges in time. Trace job 5. Compare its ID, Queued row saved at 449 ms and final Queued reply at 9,537 ms. Reconnect the link for 8/8. At 100 ms, four IDs qualify. Trace points to Zoe's refused first poll. Bo's earlier refusal was a retry.
- On the Staff board, issue IDs after enqueue. At 100 ms the crews send 198 GETs against a limit of 150. At 250 ms they send 129, with a maximum visibility delay of 266 ms. The closing receipt counts every issued GET across all three observers. Only a sample of replies appears on the floor. Goal 4 also returns Failed on the interrupted jobs.

[Watch job 1 on a phone](recordings/job-slips.mp4). Both runs start at 1×. The pauses use Replay to follow one of twelve jobs. With **First byte**, the lookup at 22 ms finds no row. The red clip is empty. With **Enqueued**, the crew gets its numbered ticket at 66 ms and reads Running at 106 ms. At 1,472 ms the three finished checks are in PostgreSQL. The crew learns that six milliseconds later, when it receives a check mark.

The dock shows what has reached the crew. The magnifier can also open an internal event. Look for a number sign on an ID, an hourglass while queued, a triangle while running, a tick on completion and a cross on a failed job. A failed job still has a record. A missing one has no paper. On a phone, orders that fit three wells use one row throughout the run.

Try tracing where the work finishes, where the result is saved and when a client sees it.

- In [An interrupted video](http://localhost:5173/campaign?chapter=upload-intake&goal=3), trace **Whole** at 1,250 ms. Node.js holds 12 + 12 + 10 MiB simultaneously. Page through the 17 pieces. **Chunks** brings the peak down to 8 MiB but leaves three pieces in PostgreSQL when Retake disconnects at 750 ms. **Delete** clears the 6 MiB. Compare **Before cleanup** with **Stored**.
- In [the Senior video queue](http://localhost:5173/campaign?chapter=video-site&goal=2), model 265 gets its hourglass at 426 ms. Model 138 is read at 470 ms. Storing 265 leaves the last client reply alone. Two unfinished jobs can fit the target.
- In [the interrupted reviews](http://localhost:5173/campaign?chapter=agent-platform&goal=4), trace the first loss at 656 ms. Confirming at pickup leaves RabbitMQ with nothing to redeliver. Allowing three attempts with confirmation after work restores 15/15 outcomes, but keeping progress in RAM repeats five checks. The first repeat is at 1,156 ms. Saving the checks in PostgreSQL removes the repeats.

## What can a free worker pick up?

[Watch the 24-second RabbitMQ comparison at 1×](recordings/broker-lanes.mp4). Watch the upper shelf in the first two runs. They use the same machines and cost the same $29/hr.

| Time | What to follow |
| --- | --- |
| 0–6 s | In [The lighting edit](http://localhost:5173/campaign?chapter=render-farm&goal=1), reserve a preview slot and let Blender B help with finals. Four red previews stack up above a teal final. The slot borrowed a long job and cannot interrupt it. Only 75% of previews make the deadline. |
| 6–12 s | Turn off borrowing. The round lens flashes when a preview goes straight to B. All previews arrive on time. With a single shared queue, 83.3% arrive on time. |
| 12–19 s | In [Shuttle pickup](http://localhost:5173/campaign?chapter=dispatch&goal=1), two nozzles and a tank set the pickup order when both classes are waiting. The chosen boxes drop through separate gates on one shelf. |
| 19–24 s | Replay the same opening at Celery B. Follow the solid teal band, then the split red one. The first two nozzles skip the shelf because workers are already free. The press straps finished work in blue. |

A diamond marks the lower queue and a circle marks the upper one. On Blender, the near socket shows which queue gets first choice. A second lens means the worker can help the other queue. Each flashes on a pickup. The lights show recent handoffs, so two can be lit together.

Try disconnecting the express worker in [the review service](http://localhost:5173/campaign?chapter=agent-platform&goal=3). Three urgent jobs remain on the upper shelf even after the lower shelf clears. The service finishes 12 of 15 jobs. Restoring the specialist clears all 15.

Purple straps mean a delivery cannot run yet. In [the crash exercise](http://localhost:5173/campaign?chapter=agent-platform&goal=4), confirm after work and allow three attempts. The tank check returns to its original place at 656 ms and becomes eligible at 1,156 ms. Without saved checks the later tool call has to wait from 1,906 to 3,206 ms for its inputs to be rebuilt. With checkpoints its retry waits only 500 ms.

## How many jobs are actually running?

[Watch Blender B at 1×](recordings/optical-printer.mp4). In the first five seconds a single preview slot takes package 5 at 2,000 ms. The exposure ends at 2,500 ms. Watch the empty holder until the next preview arrives at 3,000 ms. **Base** means you have bought no extra slots. The slots you split off from the shared pool still work.

The second run reserves two slots, adds two and lets idle workers help. Three thick packs are still under the lens when the red preview reaches the fourth holder. Its strip goes dark first. The other three stay lit. This design costs $41/hr against a $35/hr limit. The dedicated single slot passes at $29/hr.

On [Landing day](http://localhost:5173/campaign?chapter=celebrity&goal=2), start with direct reads and trace the first late delivery. Crew 3 waited 182 ms for PostgreSQL and arrived 88 ms late. Compare the crew names when stepping through a chain. Eight crews can pass their trays between the two readers before the first result gets home.

## Follow a build from RabbitMQ to S3

Try [The launch archive](http://localhost:5173/campaign?chapter=video-site&goal=1) first. Model 265 takes the Node.js CPU at 2,754 ms. Model 67 waits 217 ms. Once the build leaves for S3, the CPU serves other requests. Model 267 gets service at 2,992.64 ms, during the S3 write from 2,985.27 to 3,035.27 ms. The upload client waits until about 3,039 ms.

| Desktop build | Blueprint p95 | Package p95 | Ready | Hourly rent |
| --- | ---: | ---: | ---: | ---: |
| Inline on 1× Node.js | 240 ms | 203 ms | 7/8 | $35.50 |
| Same with two unused FFmpeg slots | 240 ms | 203 ms | 7/8 | $43.50 |
| Inline on 2× Node.js | 105 ms | 63 ms | 8/8 | $43.64 |
| 1× Node.js, RabbitMQ and two FFmpeg slots | 58 ms | 34 ms | 7/8 | $43.64 |

At the same price, both of the last two designs pass. The larger host has one more package ready at closing. The separate workers keep reads faster. Wiring RabbitMQ alone leaves all eight jobs queued. An early receipt doesn't tell the crew whether a file is ready.

[Watch the 1× close-up](recordings/encode-and-store.mp4). The first seven seconds show a read and a build. The two closing shots compare four and six FFmpeg slots under the same surge.

| What moves | What happened |
| --- | --- |
| The side drawer opens with a blue stripe | S3 served a copy. The reels stay still during an isolated read. |
| A tan package passes under the head | FFmpeg took model 265 from RabbitMQ at 422 ms. The reels run until 1,142 ms. |
| The lower drawer takes in the strapped load | S3 starts the write at 1,147 ms. The encoder can already take another job. |
| The pale master rises | S3 committed at 1,297 ms. The worker received confirmation at 1,299 ms. |

In [goal 2](http://localhost:5173/campaign?chapter=video-site&goal=2), set Node.js A to 1× and use Queue. With no workers, 72 jobs remain queued. With four slots, two builds are still running but the design passes at $51.64/hr. Six slots leave the same two late arrivals in progress and put the bill over budget.

In [goal 6](http://localhost:5173/campaign?chapter=video-site&goal=6), four slots leave nine builds outstanding. Four are queued, four are encoding and one is being written. Trace model 982 and open **Receipt**. The crew already has the ticket. The write would finish less than a millisecond after close. Six slots clear the surge. The broker and encoder now replay every accepted build. Eight waiting boxes fit on each shelf. The number beside them counts additional jobs. The carriage exposes one active build at a time and the front lights show all busy slots. Trace still selects examples so individual jobs are easy to find.

Follow model 265 in goal 2. The request reaches Node.js at 379 ms. The fiber carries it to RabbitMQ from about 418 to 422 ms. A free FFmpeg slot takes the job as soon as the broker accepts it. The acknowledgement returns through Node.js and reaches the crew at about 426 ms, long before S3 stores the output. Immediate pickups flash at the moment of transfer. Under heavy load some crossings are shorter than a frame. A fading trace stays on the receiving end of the cable. Changing its length leaves the timing unchanged.

Compare [Premiere](http://localhost:5173/campaign?chapter=premiere&goal=2), where the upper shelf holds a local copy. Disconnect one private route. Both encoders can still finish at 4,000 ms, but only the connected copy reaches S3 at 4,004 ms. In [the render farm](http://localhost:5173/campaign?chapter=render-farm&goal=1), the late preview is intact. It waited 4,000 ms and took 500 ms to render. Reserving one slot protects previews at the same $29/hr.

## Building on Node.js

[Watch one worker, two workers, a stacked copy and a chain at 1×](recordings/node-platform-cpus.mp4). The first three shots show independent workers. At 16 seconds, follow one box through Filter and Router. Both stations work on the same request.

In [Spread workers](http://localhost:5173/tutorial?lesson=kits%2Fapp-outages%2F1), tap the vacant cross on A to add a Clone. Run the outage. A loses both CPUs together. Tap the second Clone, scroll if needed, then tap the cross on B or C. You can also drag it across. Run again to get all five deliveries through the worst wave for the same seven credits. **Undo** restores both hosts.

A full pair can grow another storey where the lease allows four CPUs. Use the front lift to copy the floor. Moving that top floor transfers both workers. Each copy has its own work and shares its host's outage.

[Watch parcels pass through three pairs of modules at 1×](recordings/through.mp4) · [Edit a stack from its roof](recordings/floors.mp4)

In **Two owners**, the CPU labs and the Junior launch log, each Node.js platform has three mounts and room for two modules. Placement sets the local path. [Watch the same two readers run in parallel and in both orders on a phone](recordings/placement-touch.mp4).

- Modules on **opposite corners** work independently. Modules sharing an edge pass results from **side → front**. Either side works. A lone front module can run by itself.
- Select a module to preview its destinations. Two mint strokes on an empty socket keep the tools separate. An arrow points from one chamber into the next. An occupied socket can still accept a swap after a failed run.
- Drag a module to a lit mount or tap the module and destination. Drop onto another module to swap. A rack part replaces the occupant. **−** clears a mount. **Esc** cancels. **Undo** restores the entire move, even across hosts.
- Watch one parcel enter the Filter, pass under its scanning head and cross the joint. A busy receiver stacks up to three visible trays at its inlet. The queue can be deeper. Moving a module leaves the external fiber routes alone.
- The Filter's raised stops follow the selected stamp families for the current read or write. The Router raises one arm for the chosen owner. A linked Assembler gains a feeder for matches and still accepts direct packages. Clone has a separate side pickup for the saved record. A full tray can pass it with the pickup idle.

The [fittings](../../app/src/lib/pallet/works/module-fittings.ts) distinguish a source feeding a tray, a local transfer, a choice of two owners and a single combined reply. Two contacts do not automatically make two copies. A future broadcast would need one measured child per destination and an explicit merge or completion rule. The prototype supports one local peer per module.

Earlier saves retain their layouts. Replaying a saved build charges each stage it visits. A hand-wired chain puts its receiver in front. Open outputs and loops survive a reload until you edit that platform. Older **Two owners** saves with just a disk and two stamp rows restore Filter → Router. The opening Store and Clone still have fixed inputs and a shared gate.

### Route by a part stamp

[Play Two owners](http://localhost:5173/campaign?chapter=sharding). Eight saves arrive in a burst. Four empty pallets then ask for the latest kits. Every request has 72 ms.

[Watch the 34-second build](recordings/filter-router.mp4). The floor starts with the Filter installed. Open Node.js and select Filter or fit a Router to edit the two rows. An A or B beside each part is its configured owner. The small tag during playback shows the actual trip. It waits for a routing decision before showing an arrow. Open Node.js again to edit either rule after a run.

1. Place PostgreSQL B and connect it to Node.js with Fiber. Fit Router in the other side bay. Switch the fins and capsule in the loaded row to B. At 11 seconds, **Filter isolated** means the decision never reaches the Router. A takes every request.
2. Move Router to the front. At 16 seconds the empty pallet with fins goes to A. B has the saved kit. The lookup comes back empty.
3. Set both parts to B in the empty row too. At 22 seconds the first loaded cone goes to A. At 25 seconds the fins go to B. The 1× recording pauses for a second at the first handoff. Finish at 31 seconds to check all twelve deliveries.
4. Try swapping both modules. **Router first** means the route is chosen before the stamp is read. Undo, then try a different split.

| Experiment | Correct within 72 ms |
| --- | ---: |
| Filter isolated or Router first | 2/12 |
| Fins and capsule to B only on saves | 9/12 |
| Opposite partitions on saves and lookups | 8/12 |
| Same two families to B on both rows, Filter → Router | 12/12 |

The first late reply with both side mounts occupied arrives at 114.5 ms, 82.5 ms after the request. **Trace** shows the late nozzle. The next capsule reaches Filter at 116 ms. With opposite partitions, **Trace** pins the empty nose cone stamp on the failed read at 253 ms. Move the slider to the same instant to see the capsule being processed then. Six balanced partitions pass with Filter on either side. The grader checks each returned kit and its deadline.

In the working pair, a large box carries a write and a slim packet carries a read. Filter works from 4 to 6.5 ms. Router works from 6.5 to 9 ms. A second request can enter Filter while Router finishes the first one. The extra 2.5 ms spent routing saves more time later by spreading work across disks. The first 5 simulated ms of processing play in 1.2 seconds at 1×. The parcel starts crossing at 6.5 ms, reaches the Router center at 8 ms and exits at 9 ms. That crossing takes 360 ms on screen. It adds no network time. The fiber delivers the call at 13 ms. The ticket printer stays idle during the write, then feeds the receipt from 49 to 53 ms.

### Route by request type

In [Three CPUs](http://localhost:5173/campaign?chapter=night&goal=1&extra=1), rent up to three CPUs across two Node.js hosts. The cone and box mark the NGINX Routers for blueprint searches and direct packages. Tap a Router and a host to toggle its fiber. Connecting both hosts alternates calls across live destinations. A lit letter shows the recipient. A reinstalled Router starts disconnected.

Try the [CPU transfer](../../app/src/lib/pallet/works/__tests__/placement.test.ts). Six calls arrive at 0 ms, then one during each outage at 320 and 620 ms. The deadline is 80 ms. Four fiber hops take 16 ms in total. Each CPU job takes 32 ms. Keep searches routed to the Filter on B.

| Move | Rush on time | Maintenance on time |
| --- | ---: | ---: |
| Start with both Assemblers on A | 6/6 | 1/2 |
| Move A’s right Assembler to B’s right side | 4/6 | 1/2 |
| Add B to the Package Router, keeping A connected | 6/6 | 2/2 |

Moving the Assembler alone leaves it idle. Adding B to the route first also gives 4/6 and 1/2 because B has only a Filter. Installing a fourth CPU handles every order but exceeds the lease. Splitting the original pair keeps one Assembler available through either outage.

Use **Next lab** to try *The late search*. B goes offline during a search. The Filter can move to A. The Assemblers can both work on B or split across hosts.

### Edit a stack from its roof

Open [The late search](http://localhost:5173/campaign?chapter=night&goal=2&extra=1). Send searches to A with one Filter. Send direct packages to B with one Assembler. Use **+** beside B to add a second floor. Move the top Assembler to the other side and watch its lower copy move with it. The vent covers below mark locked mounts. **−** removes the copy. Both floors have independent CPU queues. A local transfer stays on its own floor. The building has one failure schedule and one external connection per route.

| Same hardware on a host | Rush | Maintenance | CPUs rented |
| --- | ---: | ---: | ---: |
| Three CPUs, one Assembler on A, one Filter on B | 4/6 | 1/2 | 2 |
| Three CPUs, add a floor to A | 6/6 | 1/2 | 3 |
| Three CPUs, move the second Assembler to B and route to both hosts | 6/6 | 2/2 | 3 |
| The late search, one Filter on A, stacked Assemblers on B | 6/6 | 2/2 | 3 |

In **The late search**, two packages return at 48 ms on different floors of B. Step between their receipts. **Lower** identifies the second worker. When B is under maintenance the incoming order is a search, which A can handle alone. In **Match and assemble**, adding a floor to the whole Filter → Assembler chain costs two extra CPUs. The extra capacity fixes a late search but misses the three-CPU budget. The second shot in the stack recording shows that expensive layout.

The [browser test](../../tools/art/lunar/verify-floors.mjs) exercises top edits, outage, lease, undo and reload. A separate enumeration of 108,300 lab layouts covered 830,300 requests. Every request completed exactly once, including failed replies. All 16,960 local transfers remained on the sending floor. Nine winning layouts in **The late search** used vertical scaling. Neither of the other two labs had a stacked win.

### Connect two modules

[Play Match and assemble](http://localhost:5173/campaign?chapter=night&goal=3&extra=1). The first search asks for the parts of every rocket that uses cone X. Models 1 and 3 match. Both need their own cone. Inspect the tray for two cones, a nozzle and a tank.

Move A’s Assembler from the right side to the front. It now takes the Filter’s matches. A direct order can still reach that same Assembler and delay a search. Try removing A from the Package Router.

| Three CPUs, identical workload | Rush within 112 ms | During outages | What the crew observes |
| --- | ---: | ---: | --- |
| Independent workers on A | 3/5 | 1/2 | The first search returns two blueprint IDs at 48 ms. The crew needs parts. |
| Feed A’s Filter into its Assembler | 4/5 | 2/2 | The parts are correct. Direct packages also occupy the Assembler, so the second search takes 144 ms. |
| Send direct packages only to B | 5/5 | 2/2 | At 40 ms A starts assembling the first search while filtering the second. Both crews get their parts by 112 ms. |

Each module reserves its own CPU for 32 ms. If the Assembler is busy, the order queues immediately. Its parcel joins the stack when it reaches the inlet. At 620 ms, B is offline. A receives the search at 628 ms, hands the matches directly to the other CPU at 660 ms and finishes assembly at 692 ms. The crew receives the parts at 700 ms.

The [module trace](../../app/src/lib/pallet/works/module-trace.ts) follows the original dispatch, CPU reservations and outages. A white corner marks the module that handled the selected receipt, even after it starts another job. The [browser checks](../../tools/art/lunar/verify-modules.mjs) distinguish three replies at 48 ms by their serving CPUs.

### Two sources on a Node.js platform

[Build the Junior launch log](http://localhost:5173/campaign?chapter=celebrity). On the first shift, one crew can afford to fetch both workshops directly. Fit Filter and choose both workshop sizes on the blue strip. Store by launch ID to preserve earlier launches. With no copies to pack and no Clone, the three visits use six database lookups. Carry that build into **Landing day** and only 25% of visits get current receipts in time.

Try packing the small workshops at RabbitMQ, fetching the large workshop with Filter and reading saved boxes with Clone. Put Filter and Clone on opposite sides. A gray strip preserves the selected sizes if you remove Filter.

| Change on the indexed board | Observation |
| --- | --- |
| Remove Clone | The first crew gets one receipt. Launch #10 is missing. |
| Remove Filter instead | Nine arrive. Launch #9 is missing. |
| Replace both on opposite sides, then swap them | All 48 visits succeed in either layout. Both runs make 96 database lookups. |
| Read the small workshops directly as well | The merge removes 448 duplicates. The database still does 480 lookups and just 12.5% arrive in time. |

At 200 ms the original launch reaches the ledger. The case keeps it in view while workers copy it. At 800 ms the crew sends an empty request. Both side modules contribute to one batched PostgreSQL read from 810 to 830 ms. The printer responds from 834 to 838 ms. The tray shows #10 from the box and #9 from the workshop. Use the arrows to step between launches and crew deliveries. Individual copies remain in the event log.

A second identical reader contributes no new source or throughput. The two readers must differ to form a chain. Machine motion follows the measured query, including a separate Filter probe when Redis is enabled. Merging adds no CPU charge. At 1× the first reply lasts 320 ms on screen. Later replies can take only 24 ms, so pause or use the tray to inspect them.

### Parallel reads with Redis

Keep Clone and Filter on opposite corners and enable Redis. In Landing day, Clone sends the saved read while Filter checks Redis. All eight Clone reads get to PostgreSQL before the first miss. Follow Crew 1 on the 1× replay.

| Visit | Filter's Redis round trip | Clone in SQL | Filter in SQL | Delivered |
| --- | --- | --- | --- | --- |
| Cold at 800 ms | 804–814 | 810–820 | 890–900 | 908 ms |
| Warm at 1,700 ms | 1,704–1,714 | 1,710–1,720 | No query | 1,728 ms |

The warm reply carries nine saved receipts and one Redis copy. Previously the saved read waited for Redis and the cached tray appeared as the reply left. That added 10 ms to the warm visit. Now the two readers finish independently and the later result releases the reply. Each first SQL stroke gets 589 ms of the 24-second replay. The first Filter read used to get only 18 ms.

Redis checks age on arrival. A copy is usable as soon as it arrives and expires at its exact deadline. Purging on publication also cancels an older outstanding fill for the same workshop. [Sensor history tests](../../app/src/lib/factory/__tests__/feed-cache-timing.test.ts) cover these races on the same clock.

In **A workshop doubles**, a previously unused 32-crew selection can carry into the shift. Packing that group as well takes 48 updates against a limit of 40. Crews 1–3 still lack #12 when they ask, leaving 39/42 current. In the parallel build with purge, Crew 6 waits 52 ms for the saved read and 162 ms for the direct query. Only the 162 ms wait explains the 8 ms miss because those waits overlap. Fetching it at pickup brings the indexed build to 85.71%. An eight-second Redis copy can miss #11. Purging on each launch clears the shift at 95.24%. The original load and the extra keep separate builds.

### Which reader goes first?

In [Landing day](http://localhost:5173/campaign?chapter=celebrity&goal=2), move Clone to the front. Filter starts filling a ten-receipt tray. If the tray is full, Clone passes it through without fetching. Otherwise it reads its own source, merges by launch ID and keeps the newest ten. Swap the modules to let Clone fill first.

| Same indexed build, different positions | First delivery | Database lookups | Current within 200 ms |
| --- | ---: | ---: | ---: |
| Opposite corners | 838 ms | 96 | 48 of 48 |
| Filter → Clone | 908 ms | 96 | 48 of 48 |
| Clone → Filter | 908 ms | 80 | 32 of 48 |

Follow the first Filter → Clone request. The crew sends it at 800 ms. Filter hands off #9 at 824 ms. The next database request waits 62 ms behind other callers. Clone reads at 890–900 ms and the crew receives the merged tray at 908 ms. The same number of lookups can take longer when one depends on the other.

Swapping the readers cuts 16 lookups. In the final wave the crew box already holds ten receipts, so Filter never fetches #11. **A full tray can still be stale.** In the growth shift, with the 16-crew group packed and Redis purged on launch, Clone first reaches 95.24% while Filter first reaches 90.48%. Neither order is a universal answer.

At 1× the first eight handoffs are 800 ms apart on screen. Each transfer to the stack takes 400 ms. On compressed repeats the floor finishes one transfer before sampling the next parcel. Unfinished lookups can leave trays waiting at closing. Reduced motion shows the parcel at the receiving module.

### Earlier builds

[Compare three layouts](recordings/adjacent.mp4) and [watch the earlier slide mechanism](recordings/mounts.mp4). These studies predate the open chambers. The older recordings below show manual connections.

- **Two owners** · [Filter and Router](recordings/filter-router.mp4) · [Phone replay](recordings/reverse-lead.mp4) · [Stamp routing image](art/filter-router.png)
- **Match and assemble** · [Wiring two CPUs](recordings/node-platform.mp4) · [CPU image](art/node-platform.png) · [Two handoffs at 1×](recordings/chain.mp4)
- **Landing day** · [Two readers](recordings/launch-readers.mp4) · [Both orders](recordings/launch-chain.mp4)

[The earlier 25-second study](recordings/module-paths.mp4) shows the following timings with a separate socket panel. On the current platform, the working tools and waiting parcels sit on the machine.

| Video | Look for |
| --- | --- |
| 0–8 s | Store takes the loaded pallet at 4–9 ms. The app sits idle during the disk write. The return gate opens at 49 ms. At 79 ms the empty pallet goes to Clone. |
| 8–20 s | All three workers start at 8 ms with a second job queued on each. A goes down at 300 ms. Both Assemblers disappear together and the router has no live destination for package 2. |
| 20–25 s | The same outage repeats with one Assembler on each host. B's second CPU takes package 2 at 328 ms and the crew gets it at 368 ms. |

## Moving work between writes and reads

[One test flight](http://localhost:5173/campaign?chapter=reading-list) and [Landing day](http://localhost:5173/campaign?chapter=celebrity&goal=2) share the same choice of when to fetch data. RabbitMQ packs selected items on write. Node.js can clone the saved box and add selected items directly on read. A lit strip means the route is connected. The two routes are independent. Leave a part out of both and inspect the gap. Connect it twice and check the extra work.

In New Grad, tap a part or use the + or − on the row to change the whole set. In Junior, each switch groups workshops by reach. The **8×16** switch represents eight workshops of 16 crews each. A single launch at one of those workshops has 16 destinations. The rematch moves one workshop to a 32-crew group. Old cutoff settings still load. You can also try deliberately packing only the largest workshop.

The [earlier 19-second recording](recordings/landing-day.mp4) uses the previous switch controls. It holds the routes fixed and changes the PostgreSQL index. Both runs make 32 updates and 96 database lookups.

| PostgreSQL access | Box rows examined | Slowest copy | Current in 200 ms |
| --- | ---: | ---: | ---: |
| Scan | 7,168 | 170 ms | 2.08% |
| Crew and newest launch | 448 | 330 ms | 100% |

The index saves read work but adds 10 ms per insert in this model. The lift carries ten receipts. Enlarge the case to read their launch numbers across two trays. On a failed run the case shows the first miss, while the floor stays at closing time. **Trace** moves the floor back to that delivery.

## Trace a failure on the floor

- At [Twelve different kits](http://localhost:5173/campaign?chapter=catalog), one PostgreSQL lane returns 3 of 12 kits on time. Two lanes return all 12. The trays waiting at the lift are empty because a read has yet to fetch its kit. A write arrives loaded.
- On [Landing day](http://localhost:5173/campaign?chapter=celebrity&goal=2), Clone can fill the tray before Filter checks the workshops. If that skips a needed launch, Trace lights the skipped reader. A full, correct tray passes.
- In [The launch archive](http://localhost:5173/campaign?chapter=video-site), blueprint p95 is 240 ms. The example delivery takes 274 ms, including 217 ms queued at Node.js A. Doubling the primary leaves p95 at 240 ms. Doubling the app instead brings it to 105 ms.
- In [Count the launches](http://localhost:5173/campaign?chapter=video-site&goal=4), PostgreSQL refuses the hot row at 16 ms. Node.js spent 3 ms waiting. The predicted wait for the lock never elapsed. Kafka alone logs the stamp but leaves the batch uncounted. With ClickHouse consuming the log the delay is 1 s. Inspect the paper stamp on the Order tab.
- In [Three sales forecasts](http://localhost:5173/campaign?chapter=capacity-plan&goal=3), raise the rental limit to 18 and compare warm floors of zero and four. The mean rises from 7,617.67 to 9,062.33 credits, over the 8,900 limit. Select the bill to see all three forecasts in the journal. For a highest-bill goal the journal uses the largest charge.
- In [An export rush](http://localhost:5173/campaign?chapter=hybrid-migration), start H2 at 2 s with four slots, two app Pods and four workers. The reserved plan costs 9.16 credits. Keeping the workload and the same capacity, committed costs 6.28 and owned costs 4.44. All three finish eight packages in this run. Idle rent is included in the displayed rent.

## What the player sees and what is measured

The [course](../../app/src/lib/pallet/works/course.ts) maps physical boards into syllabus order. The [shared player](../../app/src/lib/pallet/works/PalletWorks.svelte) displays placements and observations. The four operations apply to packages, blueprints and receipts. A profile maps their contents and the fitted parts to the shared engines. The renderer consumes the recorded events. A passing build is a test fixture and has no role in grading.

- The first five Senior video goals reuse the desk measurements. The final load sends six builds per second through 29 s. It requires zero unfinished and zero lost acknowledged builds at 30 s. Report refused submissions separately. Four encoder slots leave nine unfinished on the default seed. Six clear the backlog.
- The cluster and portfolio boards use the original placements, costs, forecasts and failure schedules. One optional migration rematch interrupts a host. One run can represent many days.
- The AI boards use the workload's actual queue, checkpoint and response events. Long traces show samples. The GPU service model has fixed durations, and storage machines expose two recent shelf positions. The full checks still grade the workload.

## Art direction

[Concept board](art/flight-workshop.png) · [25-second motion study](recordings/flight-workshop.mp4)

The concept board is generated reference art. Its controls and sheet metal draw on [early Mercury program imagery](https://www.nasa.gov/history/65-years-ago-nasa-formally-establishes-the-space-task-group/). The game uses original orthographic models with separate motion frames. Dark cast steel carries the weight. Nickel catches the light at the edge of each opening. The moving part reveals a read, a write, a copy, a pickup or a refusal. Small patches of enamel separate technologies.

The player can reveal settings together, inspired by [Factorio's Alt mode](https://wiki.factorio.com/Shortcut_bar), and open the pallet to inspect its contents, inspired by [shapez 2's shape viewer](https://store.steampowered.com/news/posts/?appgroupname=shapez.io&appids=1318690&enddate=1708614153&feed=steam_community_announcements).

## Repeat the playthrough

With the app development server at `http://localhost:5173`, run these from the repository root. Set `YARD_URL` for another port. The browser runner reads test fixtures from Vite and uses the visible controls to fit parts. It starts with fresh storage and verifies both failure and success at each stop, rank transitions, resume and the ending.

```sh
node tools/art/lunar/verify-tutorial.mjs
node tools/art/lunar/verify-tutorial.mjs --phone
node tools/art/lunar/verify-campaign.mjs
node tools/art/lunar/verify-campaign.mjs --phone
node tools/art/lunar/verify-modules.mjs
node tools/art/lunar/verify-modules.mjs --phone
node tools/art/lunar/verify-mounts.mjs
node tools/art/lunar/verify-floors.mjs
node tools/art/lunar/record-pace.mjs opener
node tools/art/lunar/record-pace.mjs disks
node tools/art/lunar/bake-vault.mjs --verify
node tools/art/lunar/bake-status.mjs --verify
node tools/art/lunar/record-pace.mjs cache
node tools/art/lunar/record-pace.mjs through
node tools/art/lunar/record-pace.mjs floors
node tools/art/lunar/record-fanout.mjs touch
node tools/art/lunar/bake-platform.mjs --verify
node tools/art/lunar/record-campaign.mjs
```

The adjacency recording holds both stamp rows fixed, moves the Router to the front, swaps the modules, then uses **Undo** and **Run** at 1×. The workshop recording samples the live renderer at chosen simulation times. The pacing comparison uses the actual Run control with 40 ms browser steps on both sides. To reproduce it, run `node tools/art/lunar/record-pace.mjs before` against a server at the baseline revision `ffca084`. Point the runner at the revised build and use `after`, then `compare`. All three commands use the same recording directory in the game checkout.
