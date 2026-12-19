# Campaign service buildings — art and motion review

Start with the [gallery and preflight checklist](entity-gallery.md). Compare the [same host](http://localhost:5173/gallery#api-host) in Moonshot and Sky prints. The spindle is green on both floors and the renderer keeps its jade dome. A 1×1 socket and a 2×2 logic module have distinct jobs. The [press](http://localhost:5173/gallery#works-press) in Six months of growth and Fleet contract now uses the same measured hourly changes. At hour 1 both show two served and four pending. At hour 2,161 both show nine served and fourteen pending. No press activity appears before the first recorded close.

**Local server handoff repaired.** On [Rae’s kit service, goal 1](/campaign?chapter=kit-service&goal=1), select Service floor and follow one save. The original gallery replayed a trip for each CPU mark. At 5, 6, 7, 8 and 10 ms the same box alternated between rollers. [LocalFlow](../../app/src/lib/pallet/works/local-flow.ts) now follows the measured program visit. One nozzle enters at 4–10.25 ms. The write commits at 42.25 ms. Reply finishes at 45.25 ms. The dock receives the check at 49.25 ms. See the [roof review](art-module-review.md).

**Art direction.** Keep the red gantry, cream instruments, blue enamel, bolted graphite and worn nickel edges. They give the yard the feel of a 1950s launch range. Small green service lights and the clear green S3 dome add enough futuristic detail. Save brilliant light for a live contact. In the next pass, separate dark moving parts from their beds with a pale working edge. Use RabbitMQ’s warm head over cool rollers as the contrast reference.

## From cable to cabinet

[Watch the transfer](recordings/inside-the-cabinet.mp4) · [Intake shutters](http://localhost:5173/gallery#works-queue-shutter) · [Host lift](http://localhost:5173/gallery#api-host)

The jack carries light. The service floor used to put an extra waiting stack or a rejected box near a connector regardless of the hardware underneath. The freight shed now owns its entire return. A failed delivery still trips its reader. PostgreSQL, the record vault and the cache show up to three waits on a mechanical register, then raise cargo through their own openings. PostgreSQL side drives use their own shutters. A fourth wait leaves all three windows open. The desk has no per-request queue signal for this fitting.

In Sky prints the green host opens a hatch during CPU service. A waiting request stays on the queue gauge and a joined read closes the clip. The archive lowers the drawing through its steel lip. Removing the extra copy at departure makes an immediate relay through the API harder to see, particularly where the spindle hides the last few pixels of the line. At the final replay stop, the returned fins are already seated on the dock. There is no recorded unloading interval after that stop. The compact renderer’s moving lift has been checked in the gallery. Its full operating cycle in a crowded bank remains to be followed on the floor.

## Kafka and the indexer

The [service log](http://localhost:5173/gallery#works-log) and [workshop cabinet](http://localhost:5173/gallery#desk-kafka) share the [tape transport](../../tools/art/lunar/pallet-log.js). The workshop exposes aggregate activity, so it turns the reels without inventing individual receipts. On the service floor [LogTrace](../../app/src/lib/pallet/works/log-trace.ts) follows each entry from append to pickup, skip or expiry. One tab marks the first edition and two mark a revision. A reader lifts a copy while the paper stays filed. Only the red knife withdraws a receipt.

Two inspection windows show the most recent activity on the roll. They can miss a third simultaneous pickup. At the receiving press, only the next waiting copy is visible and only once the previous load clears the well. The well lip hides most of the cone until it rises. Check this again with longer queues and mixed parts. The lens and fiber carry the part color, but small revision tabs are hard to count at phone scale.

## Elasticsearch optical reader

The [tutorial](http://localhost:5173/gallery#works-search) and [workshop](http://localhost:5173/gallery#desk-elasticsearch) use [one 3D cabinet](../../tools/art/lunar/search-reader.js). The top of the drum clipped during construction, so its installation stroke is shorter. All 21 construction poses now clear the cell edges. The workshop exposes aggregate activity. Its lens follows that activity and the four shutters stay closed.

On the service floor [SearchTrace](../../app/src/lib/pallet/works/search-trace.ts) reads the actual returned item, including a stale citation that failed inspection. It matches the source, record, version and departure before tinting a return. The lens spans the continuous busy interval while each shoe follows its own reservation. The side register shows a skipped edit in red. The outlet adds two ivory marks on a revised result. These marks are small on the phone. A rear plug can remain behind the cabinet. More than four simultaneous reads can exceed the visible windows. The display does not limit engine concurrency.

## NGINX twin valve

The [service gate](http://localhost:5173/gallery#works-gate) and [four workshop tiers](http://localhost:5173/gallery#desk-nginx) use the same [valve model](../../tools/art/lunar/pallet-gate.js). The two carrier paths sit one tile apart. Each has a counterweight, retracting stop, conveyor and lamps. Follow a slip against the brass stop to see a refusal. A through load keeps moving past the open stop. [GateTrace](../../app/src/lib/pallet/works/gate-trace.ts) matches the outbound crossing to the decision by departure and delivery. When both beds are full, further overlapping loads can be hidden. A synthetic five-load burst with a cut and out-of-order endings matched direct seeks at all twelve cursors.

[The publishing platform](http://localhost:5173/workshops/new-grad/blog-data) mounts the same head on a drawer collar. The desk reports aggregate activity, so only its inlet cycles. Its gallery includes overload and all four heights. On desktop and phone the installed valve sat between the modem and Node.js. Both reported 70.59% of publishes within 200 ms. The result panel covered the phone during measurement. Individual workshop handoffs, sustained overload and a live split decision still need review.

## One active read, several crews

- **Host sockets.** Compared all 29 poses on API and renderer, including open, closed and working under a reservation. On the floor the yoke closes only for an actual waiter. On release the empty clip reopens or the RAM window shows the stored variant. The [API wait](art/pod-clip-api.webp) and [renderer wait](art/pod-clip-wait.webp) use the same hardware. The separate refusal pin still marks overload.
- **Storage, cable and cargo.** A second reviewer found that following #2058 dimmed A even while #2055 was reading it. At 22,079 ms both tickets are neutral. One orange pulse returns at 22,079.42–22,083.42 ms. Only then does the follower’s own reply leave the renderer. Rechecked a blue drawing on #4. A blocked caller that never reaches the read shows no clip. An unsampled owner contributes no invented pulse.
- **Camera and controls.** The second reviewer confirmed the new call focus and pulse, and found a crowded landscape template button. At 568 × 320 the short label now fits. Checked the physical clip, wait, answer, motion, rewind and resize at 1366 × 768 DPR 1.25, 390 × 844 DPR 2.625 and 320 × 640 DPR 2. All 21 pixel comparisons kept square integer blocks and paused captures matched the native canvas. At 1366 × 768 DPR 1 a full bank can still extend behind the lower tools. Pan to inspect the southern row.

## Pod memory and recovery

[Play the outage](http://localhost:5173/campaign?chapter=sky-prints&goal=5) · [Integrated recording](recordings/pod-restart.mp4) · [Timing and controls](scripts/sky-prints.md#watch-a-replacement-warm-up)

- **Renderer.** A second reviewer saw a warm rental label on a dead host and identical pixels before and after the first fill. Now power loss takes the reader dark. Boot and Pod startup precede the [empty socket](art/pod-empty.webp). The [ivory slide](art/pod-fetch.webp) lifts for the outstanding table call. The [orange window](art/pod-fill.webp) seats on the first return. A second call is still pending. The two surviving domes keep their copies. Rewind and replay show the same changes.
- **API and renderer.** Checked 26 gallery poses apiece on desktop and phone. The blue and orange windows show the stored variant. A lowered brass bar marks expiry. The [red ring and raised refusal pins](art/pod-pressure.webp) remain separate from low orange windows and outer brass reservation pins at 8,018 ms in The broadcast. At 68 + 68 hosts the SQL refusal pin is hard to pick out at phone scale. Tapping the queue peak gets back to it.
- **Template, crane and cable.** The [live template](art/pod-live.webp) shows the selected Pod’s actual copy. Each crew’s neutral ticket and orange answer agree with the cable traffic on the table read and the shorter RAM route. Both use the same framing. In Keep three running, the [control caption](art/region-fiber-clear.webp) now clears the moving bed and fiber mast. A tap on the bed opens West · Fiber. The caption opens West · Control plane.

## Inspect a Pod

[API and renderer template](http://localhost:5173/gallery#pod-template) · [Trace and refit](recordings/pod-read.mp4) · [Installed routes](scripts/sky-prints.md#program-one-service)

| Equipment | Observed on the live floor |
| --- | --- |
| Fiber modem and cable | The same public crane takes saves, lookups and replies. The active core was visible in 10, 10, 9 and 10 of 16 quarter-millisecond samples on the four legs of the traced print on each device. The machine hides part of each termination. Idle cables stay dark. |
| API and renderer | The trace opens the caller after CPU work. An API RAM hit on #852 goes straight back to the crew. A print still reaches its renderer. With renderer RAM removed, #863 waited 81.7 ms and the run missed 662 orders. |
| Read chamber and memory cam | A neutral ticket sits inside the first or fallback chamber. RAM shows the actual [blue](art/pod-read-blue.webp) or [orange](art/pod-read-orange.webp) fins. Changing a fitting hides that sample. Cancel restores it. All twelve gallery poses were distinct on both browser sizes. |
| Archive and standby | The unready press loses its revision caption. A marked caller with no destination led to the failed binding. Once B was fitted to the API, #2040 returned v2 from B. |
| Host and Pod | In Moonshot an empty online socket, host boot, Pod startup and active spindle all tested separately. At 26.8 s eight hosts were down. They were booting at 32.4 s, starting Pods at 35.5 s and ready at 36.26 s. The vacancy count agreed with 2,988 snapshot checks. |

The second reviewer repeated both repairs at 568 × 320 and 667 × 375. The narrow replay slider gained space by grouping the request number with the clock. The short landscape view now keeps the entire route beside the controls. The next art question is how to distinguish a cold replacement from a warm sibling during a burst without opening the template.

## Common platform and public entrance

[Deck](http://localhost:5173/gallery#deck-tile) · [Modem](http://localhost:5173/gallery#works-fiber) · [Dock](http://localhost:5173/gallery#works-uplink) · [Template](art/pod-template.webp) · [Viewport evidence](viewport-identity-audit.md#shared-platform-and-modem-pass)

- **Workshop desk and regional yard.** Catalog launch exercised six boom poses, measured ingress and replies. Dispatch showed actual broker admissions. Selecting the arm opened Public fiber and West · Fiber on desktop and phone. In Keep three running, one connected host answered 134/261 at 3.5 s. The unconnected host had no customer cable. The regional snapshot has totals only. Details can put the control caption close to the right edge of the loading bed.
- **Service and film floors.** Product catalog now shows the same arm above a single rocket at 110 ms and six by completion at 549 ms. The projection booth keeps its local screen. It plays a delivered film at 5,514 ms. The narrow layout retained Key, rental, processor and Pod count down to 320 CSS pixels. A paused film, real completion and rewind were checked.
- **Storage.** The original 50-pose Sky prints sheet was a second design. It has been retired. [Compare all five PostgreSQL views](entity-gallery.md#postgresql). Each uses the native vault, with its registered carriage, shelf and coupling. The desk writer adds socket hardware at higher tiers.

## Sky prints

On the [opening shift](/campaign?chapter=sky-prints&goal=1), use **Cable** on the empty tile between the copper and grey runs. The server with a red cross is already installed. At 1/64×, follow Rae’s save before the first drawing opens. These measurements use seed 7143.

| Part | What to look for on the live deck |
| --- | --- |
| Public fiber and berth | The same nine-pose crane and crew dock serve the Tutorial and Sky prints. Follow the incoming strand over the drum and along the copper to Node.js in 4 ms. Check the other strand on the reply. The landing hides the cable passing underneath. A paused frame freezes the pose and the light together. |
| Pod template | Open a host at 7,074 ms in Dark archive. Empty, starting and unoccupied sockets stay bare. A running Pod previews the selected service’s actual read chambers. Dragging a call moves the chamber with the pointer. Cancel discards it. Deploy and Undo remeasure the installation. |
| Pod memory | The empty slot exposes the registration mark. A brass cam and hand distinguish 1, 5 and 30 s on the full-size plate. The fitting is configuration. Read hits, misses and stale results belong to the Pod that made the call. |
| Node.js | The blue cabinet has cooling fins, a card slot and a green hexagonal head. At slow speed the rotor follows the CPU reservation from 1,204 to 1,215.36 ms. The next hop takes 4 ms. |
| PostgreSQL | The far ear extends and the trunk presses a record from 1,219.36 to 1,252.70 ms. The receipt gets home at 1,260.70 ms. Compare the near ear and returning drawer during the first open at 2,019.36–2,052.70 ms. |
| Fins and paper | The blue fins taper inward. Orange tips sit at the outside of the revised pair. A save brings the fins to the drawer and returns a green receipt. An open sends a neutral address pulse. Blue or orange light carries the actual drawing back. Look for the physical fins at each working machine and the receiving dock. |
| Read-only standby | Add **Standby +** on [Dark archive](/campaign?chapter=sky-prints&goal=5). The same vault with a side coupling on feed B applies blue at 1,290.03 ms and orange at 6,090.03 ms. The primary dims at 12 s. Direct entry still misses 1,024 replies until the callers can reach B. [Fit both fallback calls](scripts/sky-prints.md#program-one-service) to see all 2,268 arrive on time for 13.77 credits. |
| Host banks | On [Every launch site](/campaign?chapter=sky-prints&goal=7), compare 68 APIs and 68 renderers at 0, 4.32 and 26.7 s. Brass pins hold reserved sockets, then green heads and jade domes separate the rows. At peak, red heads and raised magazines localize the API queues. Pulses can overlap on a busy trunk. Use Trace for a single request. |

**A fast wrong answer.** On [The wrong fins](/campaign?chapter=sky-prints&goal=4), seek to 7,040 ms and choose **1 wrong · Trace**. Print #434 asks for orange. The renderer sends cached blue at 7,030.73 ms and the crew gets it in 38.73 ms. Close the trace, move Print RAM from 30 s through 5 s to 1 s and select **#434** again. The same request now visits PostgreSQL and delivers orange in 80.06 ms. Both fit the deadline. Only the second returns the right part. Across the shift the stale count fell from 400 to zero with the bill unchanged at 5.04 cr.

Checked normal speed, slow playback, paused seeks, rewind and reduced motion in Chromium at 1366 × 768 and 390 × 844 (DPR 2.625). At 1,273 ms no 2 × 2 block split across the sampled terminal area on either screen. At one physical pixel per art pixel, the queue is easier to spot than the individual rotor blades.

From `tools/art/lunar`, run `node bake-vault.mjs --verify` for both database lifts, `node bake-pod-memory.mjs --verify` for the memory module, `node bake-scale-host.mjs --verify` for the API and `node bake-fin-cargo.mjs --verify` for the four loads. The shared host, renderer, kit and grid cargo atlases also passed their comparisons.

### A receipt, a copy and a refusal

[See the primary and standby](recordings/postgres-lift.mp4) · [Two revisions at once](art/postgres-lift.webp) · [Standby read on a phone](art/postgres-reply-phone.webp)

- **Fork, drive and shelf.** The idle fork rests at the inlet. A write lifts a new part behind the existing row. Only the commit changes the shelf. Read #1 stays on its own carriage through 2,052.70 ms even when a second core starts at 2,034.73 ms. The original stays put. A queued job gets no stroke until admitted.
- **Overload and recovery.** The red refusal pin trips at 2,178.46 ms on the overloaded third shift. In Dark archive the queue shortcut shows three waiting. Feed A goes dark with orange retained. B returns orange for #1081 and the recovered A keeps its volume. Verified motion, paused seeks and resize at DPR 1.25, 2 and 2.625.

In [Dark archive](/campaign?chapter=sky-prints&goal=5), add **Standby +** and trace the orange fins save. At 6,053 ms the mint receipt travels below the orange copy. Each has a separate core until the branch. At 6,057 ms the fins reach the standby lift. **End request** leaves the receipt with the crew while B still holds blue. **End copy** shows B switching to orange 29.3 ms later.

On [The broadcast](/campaign?chapter=sky-prints&goal=6), the amber slides show queue depth in bands of 1–2, 3–6 and 7 or more. At 7,140 ms API B 18,5 has 13 waiting. At 7,650 ms renderer B 18,7 has an empty socket and a raised red pin. Trace miss #1651 at 7,645 ms to see why. The request waited 140.2 ms at the API and reached the renderer with 0.5 ms left for 15.4 ms of work.

The renderer’s last refusal occurs at 18,155.73 ms. The pin sinks into its nickel socket and clears at 18,256 ms, even though inspection still reports 14 refused this second. Reduced motion holds the raised pose until the same cutoff. Checked at 1366 × 768 and 390 × 844. From `tools/art/lunar`, run `node bake-shipyard.mjs --verify` to check pin travel at each load.

## Earlier Shipyard prototype

[Integrated replay](recordings/shipyard.mp4) · [Renderer queue](art/shipyard-queue.webp) · [Outage](art/shipyard-cut.webp) · [240 hosts](art/shipyard-load.webp)

| Part | Observed in play |
| --- | --- |
| Crew uplink, copper trunk and junctions | Raised the ivory mast above the central switch. Repeated collars meet at the deck edges. Copper goes grey when cut. Repair restores the exact prior run. |
| Request and return cases | Warm requests and cyan responses follow measured switch paths at 1/64 speed. The case disappears mid-flight on a timeout. A sampled reply leaving at 2,489.273 ms expired at 2,491.034 ms, 44% of the way home. |
| API head and renderer dome | Blue rotor and jade scan arm remain distinct at rest, in motion and when packed together. The red bow signals pressure. Stopping at the 12-deep queue shows 100% CPU, 12 waiting and eight refused. After extending the row the stack clears. |
| Intake magazine | One, two and three trays indicate 1–2, 3–6 and 7+ jobs waiting. Red pin indicates a refusal in this second. Tap for counts. Busy, blocked and idle states can differ between neighbours. |
| Power and leases | At 8 s feed A goes dark. At 14 s it starts booting, at 17 s the Pod warms and at 18 s it can take work. The other bank continues. Elastic sites fill in waves during Deep space. |

The two host atlases share all 84 frame registrations. An independent reviewer caught a one-second phase lag, early visual deliveries and an unreadable phone focus. Host motion now uses the exact cursor. Selecting a queue zooms to the offending host. On phones **Center deck** fits the large formation at minimum pitch. More than one case can overlap on a busy trunk. Inspect individual queues for exact pressure.

## The PostgreSQL writer

[Watch the two goals](recordings/mounted-disk.mp4) · [In-place restart](art/mounted-disk-restart.webp) · [Detached](art/mounted-disk-detached.webp) · [Mounted on H2](art/mounted-disk-attached.webp)

| Equipment | Evidence from the live platform |
| --- | --- |
| Crews, capsule, solar array and receipt | Both parts leave on the save. Only the check comes back at 2,041.33 ms. A successful read returns both parts. A missing writer leaves the dock empty. |
| H1, PostgreSQL and local disk | The empty spindle gains a copper stack at commit. The amber starter rises at 4 s without removing the stack. At 7 s Pod 4 replaces Pod 1 with an empty drive. The empty read still moves the head. |
| Volume bed, spindle, clamps and coupling | The cross marks a vacant bed. Fitting a volume moves the spindle off the rack and leaves a split coupling. The copper lead follows the mount. When disconnected the clamps open and the stack stays. Only real service moves the head and jaws. Checked all eight positions, pause and backward seeks. |
| Scheduler and green leads | Idle before traffic, placement at startup, one pending writer during the mismatch. The scheduler neither handles a customer read nor loses its own disk. The blue lead reaches H2 without going through the controller or cradle. |
| H2, power breaker and recovery | Absent on the single-host floor. Selecting zone B leaves a powered spare with no eligible mount. In A the spare mounts at 5 s, becomes ready at 6 s, and serves at 8 s. H1 stays dark until 11 s, then boots. |

An independent reviewer caught a blue cable touching the detached cradle on a phone and a read arm that skipped most of its return. Rechecked after moving the spare across the aisle and pacing the full reservation. At 1× the 33.33 ms read takes about 2.67 s on screen. A pending writer issues no read.

**Recovery line follow-up.** At 7,004 ms the single-slot writer has two lanes busy, fourteen calls waiting and one [refused save](art/recovery-line-refused.webp). Fitting the second blade adds two independently lit lanes. The [same save queues](art/recovery-line-accepted.webp) with thirteen calls waiting and no refusal. The volume keeps one spindle. The later lookup only shows its result once the read finishes.

## The launch fleet

[Watch Moonshot](recordings/moonshot.mp4) · [Four banks on the phone](art/moonshot-phone.webp) · [Cut](art/moonshot-power.webp) · [Recovery](art/moonshot-recovered.webp)

| Equipment | Evidence from the live platform |
| --- | --- |
| Crew crane and blue fiber | During the opening second there is no drawing to unload. In the rush a sampled read enters the fleet directly and its reply returns along the same cable. A full second’s missed reads changes the tally without throwing a fictitious carton off the crane. |
| Kubernetes control wheel and green lead | Starts turning during Pod startup without a customer. At 25 s a warm fleet serves the public with no new starts. A supply cut leaves Pods pending. Check 35 s for 64 ready hosts but only 48 ready Pods, then 36 s for recovery. The two cable heads have separate contacts even on the phone. |
| Host and reservation clamps | One native tile per building. The dark socket is outside the limit. A vacant blue socket can take a rental. Compare the unbooked and clamped rows during the shortage. A reserved cold machine still needs its lift and a new Pod. The two banks of 42 poses cover disabled, empty, warm, ready, offline, unavailable, host startup, Pod startup, busy and overload. Verified the sheet against the bake. |
| Reader and power supply | Watch the 3 s lift and 1 s start separately. At 26 s supply A trips. The surviving banks keep serving. Requests back up during the 4,600/s rush. A replacement starts at 35 s and the queue clears over the next two seconds. Pausing, seeking backward and returning to the cut restores the same pixels. |

The independent review caught a silver termination under a row of sockets and two crossed fibers hidden by the phone controls. The array now uses its full rim for routing. Both controls sit above the feed on the narrow layout. A short display can scroll down to the host controls.

The same routing review covered the smaller racks. The controller no longer receives the completion flash at 6,004 ms in Assembly shift. In Launch control, check the crew fiber to H2 during H1’s outage. On the storage recovery board, the controller wheel stays available when the writer exits. A warm H2 with the volume in its zone returns the correct record in 41.33 ms. Release day sends both versions through their serving host. See [the PostgreSQL writer](#the-postgresql-writer) for the retained row.

## The two vaults

[Play the cut](http://localhost:5173/campaign?chapter=two-launch-sites&goal=3) · [Watch the handoff](recordings/two-launch-sites.mp4) · [Phone](art/two-launch-sites.webp) · [Call lamps](art-module-review.md#the-commit-lamps)

An independent observer saw Iris displace Kai on both shelves at 65 ms. Each vault now carries two physical registers. The brass number follows the selected kit in both cameras. The digits show the actual contents of the mounted pockets. Other records can be remounted.

| Equipment | What to watch |
| --- | --- |
| Launch dock, PostgreSQL fork and dispatch jaw | The writer picks up Kai’s change at 20.5 ms. The first row advances to v2 at 52.5. The jaw holds the nozzle for dispatch. At 90 ms the replica still has v1. Iris can use the other pocket. A late but delivered receipt leaves the dock unmarked. |
| Fiber and replica | Departure at 132.5, remote apply at 139.5, confirmation back at 143.5 ms. Only the last event lights the second Call lamp. A cut during the return can lose the confirmation even when both shelves agree. |
| Interrupted copy and recovery | At 160 ms in the cut, Paz’s #5 can be v2 on one shelf and v1 on the other. The loss counter belongs on the cable. The link recovers at 250 ms. Tao’s #9 commits at 337.5 and reaches the second shelf at 362.5. No capacity overload in this traffic. |
| Lease key, dark writer and new writer | Loss at 260 ms leaves the original key active. Early promotion produces two red keys from 265 up to 320. Waiting until 320 leaves one brass key. The promoted replica serves Noa, then stores Iris’s draft at 447.5 ms. Checked the top and both side hit areas during the change. |

The replay shortcuts bring the relevant switch into view. On a short landscape phone the ordinary service tab can still require a pan to see the lower register. The roof keeps both keys in view at 844×390. At 690×360 a touch run reached 2/2 by tapping Local on the building. Both registers fit while watching. The Call labels partially cover the lower row during configuration. Unpaired PostgreSQL retained its original casing in the museum and Six launch crews.

## The model chambers

[The review room](http://localhost:5173/campaign?chapter=review-room&goal=1) · [Playthrough](recordings/review-room.mp4) · [Phone view](art/review-room.webp) · [Roof](art-module-review.md#the-model-ticket)

One window used to hide all but the oldest active job. The new building has two roller beds per storey. Follow the projector and the segmented dial to tell a working chamber from a parked print. The shutters mark positions with no fitted worker. The shared orange drive turns with the oldest active slot.

| Mechanism | Idle, load and release |
| --- | --- |
| RabbitMQ rollers, ears and gate | Four complete kits arrive. Three slots start at 23.75, 34 and 42.5 ms. The fourth kit waits. The cone enters at 2,014.25 ms and stays at the broker for 4,019.75 ms. Its carrier slips below the roller lip on pickup. Reserving slots raises the second rail. |
| Blender platen, scanner and dial | Empty rollers start dark. A2 holds the completed second final during the 6,034–6,038 ms flight. The wire cone replaces it on arrival. At 6,250 ms A1 scans a tall kit and A2 scans the cone. At 6,538 ms the cone becomes a solid print. The selected bed keeps its gold tag when Watch queue stops. |
| Capacity, shutters and hood | A third and fourth fitted slot open the upper floor. At 6,950 ms in the early rush all four positions are distinct. Seeking to 18,000 ms and back restored identical bed pixels on phone and desktop. The upper drive opens the correct worker when tapped. The roof reserves the installed height including moving ears. |
| Borrow switch | At 15,500 ms in the late rush A has two parked prints while B is overloaded. Enable help and replay the burst. The switch flashes amber only during an actual pickup from the other queue. Rewind and release both clear it. With both switches enabled B can render a final before the first cone in the last goal. |

The independent pass compared 144 staffing and workload combinations against slot records, including work still running at close. The bake retained 77 earlier task frames and 37 earlier cargo cells. Reduced motion holds a working pose. There is no worker crash in this workload. The observed blockage is waiting for a free slot.

## The launch reader

[Play the eight-crew burst](http://localhost:5173/campaign?chapter=launch-uplink&goal=2) · [Watch all four goals](recordings/uplink-crews.mp4) · [Trace the reply](art-module-review.md#the-shared-exit)

| Part | Idle, movement, pressure and recovery |
| --- | --- |
| Gantry, cassette and jack | The gantry swings independently. Follow the deck fiber. In the first shift two grooves start empty. Crew 1 rises, Crew 2 waits at 12 ms and Crew 3 fills the released place at 24. Four and eight places add storage. One jack at a time reaches the cyan reader. |
| Optical head and case | The lens crosses the active case in nine poses. Rewind to 6 ms in the burst. The two admitted cases are both present. Only one is sending. At 12 ms the reader changes bays. A gold clip marks the selected case, leaving the painted face visible. Reduced motion keeps the active head in place. |
| Overload catch | The first draft threw six unsent cases onto the wire and flashed a fault on the good reader. They now land on the striped tray behind it. At 0 ms step through the six refusals. At 6 ms tap the top case to inspect the dock. At 35 ms the shutter is clear and the same point hits empty deck. The tray shows at most six cases. The loss tally counts every refusal. |
| Receiving rack and CPUs | At 12 ms per send on the opening floor, all ten leave the dock. Crew 6 hits a full Node.js intake at 76 ms. A second CPU clears the ten. In the burst a faster feed fills intake again. Fit two waiting places or expand the CPU bank. Both retain the existing cable. |
| Pickup drawer and printer | Empty requests carry cream slips. At 61 ms on the final split build a cone and fins share the landing with a separately printed proof of a save. A lost save cannot print that proof. The 32 existing lift, page, drawer and proof images retained their pixels and pivots in the rebake. |

## The film chamber

[Watch the live installation](recordings/launch-film.mp4) · [Inspect the producer](art-module-review.md#the-film-ticket) · [Follow the reel on a phone](art/launch-film.webp)

| Building or mechanism | What the replay establishes |
| --- | --- |
| Node.js and RabbitMQ | Intake uses the same reel at the processor and on the belt. The idle broker fills from 19.75 ms. At 2,200 ms HD #1 sits under the encoder while Preview #2 waits. Tabs still indicate service class, independent of film color. The burst forms a backlog. It does not demonstrate a capacity rejection. |
| FFmpeg gate, hub and optical head | At rest the bed is empty and the spare machine is dark. The gate clears the tall stack and the hub stays engaged for the service interval. A moving point of light marks the exposure. Reduced motion centers it. The original gate lost the first film by 120 ms, long before its 1,023.75 ms release. |
| Slot cassettes | With two A slots on opening night, look at 2,500 ms. HD #1 occupies the bed and Preview #3 fills the cyan cassette. Each slot advances from its own worker times. The oldest active job gets the large bed. Fast concurrent work may appear only on a cassette. |
| Private fiber and outlet | Start goal three directly with one slot on each machine. Install S3 and connect A only. In Receipts, select the refused upload at 3,000 ms. The source is intact. Two red latches show that the crew has neither a receipt nor a copy. HD #1 commits at 4,026 ms. HD #3 stops at B at 4,028.5 ms. The amber shutter and sealed stack stay visible. Add the second cable to store both by 4,032.5 ms. |
| S3 and simultaneous motion | On the final split build at 1,023.75 ms the first upload and another pickup share the clock. The two pockets show recent arrivals. Preview and HD from one source can occupy separate pockets. The archive count comes from actual writes. |

The original replay spent 9.747 screen seconds on the opening 100 simulated milliseconds. The shared pace now gives both disputed pickups 320 screen ms each, HD service about 1,636 and preview service 950. Repeated work compresses. A separate review checked 47,614 round trips between screen and simulation time across 504 runs. Original task poses and pivots survived the atlas extension.

## The two-pocket cache

[Compare the policies](recordings/museum-cache.mp4) · [Follow the ticket](art-module-review.md#the-museum-ticket)

| Mechanism | Evidence on the platform |
| --- | --- |
| Fan case, bypass and pickup | The resting green case has two empty pockets. During a visit the guarded rotors counter-rotate. At 167.75 ms a loaded save leaves on the bypass with its nozzle. The original blue fins stay visible. At 206.75 the arm lowers a clone of the fins. |
| Purge shoe and jaws | With the shared route and Purge, watch 216–217 ms. The red jaws take the original before Bo receives his earlier clone. The split route clears the shelf sooner. A miss now reaches the origin and a nozzle rises into the vacancy at 258. |
| Rail, gold tab and two inserts | On the fourth direct start the two pockets fill at 149 and 234. At 264.25 a hit moves the tab under LRU. FIFO keeps it in place. At full capacity the 398–399 ms stroke discards one part, then seats Tao’s tank. The survivor stays put. Reversing the replacement restores both inserts. |
| PostgreSQL | Opening the old address after saving the nozzle shows the fins still on the blue rack under Per edition. The same family key can occupy two sockets. A third record rotates the working pair. Under Shared the old edition is overwritten. |
| Gantry and stand | Bo’s stale fins and Rae’s receipt arrive only 4.75 simulated ms apart. The stand has time to raise each proof before clearing. At 244 ms the roof, stand and ticket agree on Rae. The stopped failure replay still selects Bo. |

Observed full capacity, bypass, stale delivery, eviction and recovery. A full shelf accepts a replacement. The tour does not exercise a disk outage or a blocked cache port. The far side of the case can clip in portrait. On short landscape screens the top of the crane can leave the viewport.

## The recall counter

[Watch the integrated reader](recordings/crew-records.mp4) · [Follow Pack](art-module-review.md#the-assembly-press)

- **PostgreSQL.** At rest the last bank stays latched. The admission shoe, waiting fork, drum, side lift and outbound rollers move independently. Green windows count reads and amber windows count writes. In One shared nozzle, pause at 71 ms with copies. A late save lights all nine windows. An old fitting initially covered three. With the nozzle keyed, the single rewrite leaves the disk free for the next two-row read. The serial reservations covered 4,467 record strokes in the layout sweep, including reverse seeks. All writes become visible together at commit.
- **Launch dock.** The loaded seat clears before Intake rises. On the final recall, compare the dispatch at 2.5, 3 and 5 ms. A broken return leaves the lift empty. A receipt raises the check. An assembled pickup raises one rocket or engine. The late clock at 121 ms and the red rejection of an on-time stale engine at 57.25 ms are different signals. The latter still opens to tank 3 at v1 when v2 was promised.
- **Recovery.** Switching to on-order assembly gives the edit the disk before Repair 1. Its fresh engine arrives in 74.25 ms. For all 1,344 assembled deliveries on the straight layouts, including 16 stale and 367 late, the handoff had at least 460 ms of screen time at 1×. Checked both phone and desktop, reverse seeks and a paused lift. No disk outage was part of this workload.

## The depot return belt

[Watch the integrated floor](recordings/depot-reader.mp4) · [SQL and Reply](art-module-review.md#the-depot-reader)

| Hardware | Observed on the platform | Remaining check |
| --- | --- | --- |
| PostgreSQL elephant, wheel and comb | Idle wheel stops at the brass pin. The first scan occupies 12.25–26.25 ms, with two milliseconds of setup. The head advances once per row. An indexed lookup engages the turquoise comb. The five-row rush read ends at 19.25 ms. | Review a read interleaved with writes on the same disk. |
| Intake shoe, guides and forks | Two slips wait at 67 ms in Search rush. At 77 ms Rae owns the disk, Tao waits and Sol’s first return is leaving. Earlier versions stacked both directions on the rollers. The indexed save burst at 39 ms shows two pointed loads with separate supports. | The rack displays at most three waiting loads. Check overflow feedback if a larger burst uses this reader. |
| Output shoe, rollers and cable | The outgoing car is orange at 28 ms, purple at 31 and teal at 35. Each reserves 3.5 ms, then travels for 4 ms. SQL takes them at 33.75, 37.25 and 40.75. Receipts run alone. A synthetic empty search returned a control envelope and zero rows. | Check the empty envelope on a playable customer request. No cable outage in these five orders. |
| Crane and delivery tray | The final lift was empty when pausing at the exact handoff. Selecting a receipt or the name at the dock now freezes the selected delivery. Tapping Tao at the end of Search rush reveals his orange plans even when the recap follows Sol. | Use **↑ Goal** to return to the brief on short landscape phones. The whole yard and editor can require a pan. |

The reader replays the existing disk and wire reservations. A forward and reverse comparison sampled 18,878 cursor positions across the five orders, including 3,344 with both drives busy. The keeper count, customer checks and deadlines stayed unchanged.

## The open kit carrier

[Store, clone and switch hosts](recordings/kit-inserts.mp4) · [Local file A](art/kit-file-A.webp) · [Local file B](art/kit-file-B.webp)

| Hardware | Seen on the platform | Limit or next check |
| --- | --- | --- |
| PostgreSQL pockets, receiving lift and fork | Idle blue fins. The white-rimmed nozzle rises beside them during 16–26 ms. The fork seats it before the 45 ms commit. The dock receives the check at 53 ms. Two nozzles are visible during the first lift out at 110 ms. The original stays put. Seeking back before admission restores the fins. | During the stroke the moving part covers the pocket. The commit mark determines which version can be read. Recheck simultaneous replacement of the same key on parallel drawers. |
| One-tile SQLite file and lamp | Blue at rest, amber under the local operation. The shelf still shows fins at 40 ms and changes to a nozzle at 42.25 ms. At 123 ms the other host is reading fins. Switching either direction at a fixed cursor keeps the files distinct. Switching to the shared database removes both mounts. | Shows the addressed row. It does not show total capacity. No independent local outage exercised here. |
| Crane paper lift and clock | The repaired route left only 206 ms of screen time. The check barely cleared the sill. The first confirmed save now gets up to 960 ms of screen time inside the replay budget. At 62 simulated ms the complete check is clickable. In Launch crews a late check and clock fit between 91.25 and 92 ms and clear for the next ticket. | The clickable paper shares the lift pose. Tested the first receipt on 26 finite intervals and tried rewind and reduced motion. Check later back-to-back writes separately. |
| Disk lanes and pool | One lane left Kit 4 waiting 34 ms and 1.25 ms late. Two cleared the spaced rush. The next burst backed up at the pool with one open connection. Four recovered, as did ten. | The desk still needs text to explain which wait made a copy late. |

The same atlas serves desktop and phone. Checked live movement, still frames, rewind and resize at 1280×760 DPR 1.25, 1440×900 DPR 2, 390×844 DPR 2.625 and 360×690 DPR 2 with reduced motion. Each 73×70 sample across the receiving lift had 5,110 uniform art pixels. The physical pitch was one or two pixels on both axes. The sky and floor origins agreed. Switching A and B at 123 ms preserved the file and cursor at normal zoom and close-up after rotation to 640×360, 740×360, 812×375 and 844×390. The brief and long tool lists can still scroll.

## Replay notes

Open the named Campaign goal on its starter, select Service floor when available, and scrub Replay. Times are simulated milliseconds unless marked otherwise. **P1** means a player could misread the operation. **P2** means the action needs more contrast. **Keep** identifies a useful reference.

| Building | What changes on the floor | Priority and next check |
| --- | --- | --- |
| Launch dock and gantry | [The dock receipt](#the-dock-receipt) stands up between the rollers. The cone and nozzle rise from separate sockets on a read. | **Keep** Compare a late acknowledgement with one lost in transit. |
| Buffered uplink | Launch uplink 4, 0–72. The roof fills with striped packets, a single load sits at the right jack and returned parts sit on a separate red lip. | **Keep** Check that lip with two returns. The separation makes direction clear without arrows. |
| Node.js with SQLite | Kit service 1, 5–44. Green badge and blue feather identify separate jobs. One box used to cross the rollers repeatedly. | **Rechecked** One inbound nozzle, one write, one outbound receipt. |
| Node.js with CPU lanes | Launch uplink 4, 36–72. The illuminated roller switches sides. The permanent plus control competes with the center of the casting. | **P2** Keep both steel throats clear. Dim the add control during playback. |
| Open processor | Fifth disk 2, 2521. The pallet sits below a silver spindle. The catch is lost against the black well. | **P2** Put a short ivory stripe on the moving jaw, visible past the carton. |
| PostgreSQL | Museum tickets 4, 24–138. A trunk works above the blue vault. A second marked package comes forward while the original stays shelved. Blueprint depot 2, 73–80 shows a queue on the outer apron. On the open roof at 86 ms, [the reader](art-module-review.md#the-depot-reader) shows Rae checking row 9 as Sol’s plans reach Node.js. | **Keep** Preserve the shelf and delivery lip in one view. The player can see what a copy means. |
| Replica | [Two launch sites 3](/campaign?chapter=two-launch-sites&goal=3), 58, 76, 95. The primary offers v2, the replica works while still showing v1, then displays v2. Only the broken link goes red. | **Keep** Use the two readable version plates as the benchmark for stale data. |
| Old and new disks | [The fifth disk](#the-fifth-disk), 1204. Four source drives are reading while the destination writes. All five have a second job waiting. | **Rechecked** See the same heads, queue flags and revisions on the two decks. |
| Receipt store | [The receipt press](#the-receipt-press) keeps the paper on the roof while a separate head counts a batch. The log can advance during the stroke. | **Rechecked** Both jumps land on the roof after rotation. Check a counter outage with a batch in flight when a workload exposes it. |
| Cache | Museum tickets 4, 138, 156, 266. The green fan case goes from empty to one and then two visible copies. | [Rechecked with the gold tab](#the-two-pocket-cache). On a hit, the pickup shoe lowers a duplicate. The empty bypass opens on a miss. Revisit the latch contrast at minimum zoom. |
| Redis | Control room 1. Shared context stays on the shelf while the claw lowers a copy. An unplugged bay is empty. | **Keep** the original record visible. Check eviction under a separate workload. |
| DNS | [Mission relay](#the-crew-address-clock). The receiver moves on fresh queries. The crew’s address remains on its own dial until expiry. | **Keep** Revisit the no-answer lamp if a public outage closes every entrance. |
| WAN | Mission relay 4, 2020–2115 and 8300. Mint call and blue return travel opposite ways inside the guides. The contacts retract and the line breaks on failure. | **Keep** Direction, color and physical separation all agree. |
| RabbitMQ | Launch replays 4, 0–510. The copper head stays above the filling belt. A visible +6 accounts for the hidden tail. | **Keep** Keep the near lip clear of the count when the queue shrinks. |
| FFmpeg | Launch replays 4, 52–130. A carton passes under the green reels from left to right. Later in the same job only the small port light is conspicuous. | **P2** Put a pale witness mark on one rotating hub so a busy reel reads at a distance. |
| S3 | Launch replays 4, 1028–1360 and 8000. A port lights, a carton rises behind the lower sill, then both pockets show stored output. | **Keep** Retain the transparent dome and visible grips. The two pockets read as examples, so leave total count to the inspector. |
| FFmpeg with S3 | Launch archive 6, 990–1040. A second package moves from drawer to top bin while the first remains at the reel. | **Revised** [The storage shutter](#launch-archive) lifts the committed rocket clear of the working carton. |
| Blender | Review room 1, 6,038–6,538 ms. Observe a cone and a full kit side by side. | **Verified** [Independent chambers](#the-model-chambers) keep the finished print seated with mint pins until the next pickup. |
| Celery | Control room 1, 3 and 4. A nickel shoe touches the admitted carton, a stripe reports a full provider and debris leaves the failed slot. | **Keep** the separated slot lights. Revisit concurrent strokes at minimum scale. |
| GPU | [Flight computer](#the-teleprinter). Twin fans, shuttered bays, ready sockets, crossed contacts, lifting jaws and a pale flag on the selected job. | **Rechecked** Four simultaneous owners are distinguishable on the phone. A failed socket stays on the bill. |
| Pod controller | Assembly shift 3, 3800. A wheel housing and ten mint plates show the requested workers separately from H1. | **P2** Make the last issued plate visibly latch as a host takes work. |
| Host deck | Launch control 2, 2300. H1 shows two blue working cells, H2 an empty deck. Launch screenings 3 at 3100 shows three loaded cells. | **P2** Strengthen the supports between the raised plate and base. At phone scale the upper deck could read as floating. |
| OTel | Launch screenings 3, 0–3100. An orange barrel changes angle and its dark lens lights cyan. | **Keep** The instrument has a clear purpose without extra graphics. |
| Export timer | Launch screenings 3, 5050–5700. A marked slip rises and clears the ivory terminal. The violet 5 s setting stays on the glass. | **Keep** This is a good model for distinguishing settings from live activity. |
| Host banks | Fleet contract. The blue rental cabinet counts ready hosts. Orange contacts rise during boot, blue contacts lower while billed cooling continues. The copper cabinet shows an X over failed capacity. | [Inspect the outage](art/fleet-outage.webp) and the first hour of day 133. |
| Billing | Fleet contract. Green digits and the retained printed slip refer to the latest closed day. The cover, term and renewal controls sit below the terminal. | Keep a clear aisle in front of the carriage. An engraved day mark could make the billing interval clearer. |

## The Pod press and the host banks

[Watch both shifts on the Campaign floor](recordings/fleet-peak.mp4) · [Waiting for Pods](art/fleet-starting.webp) · [Waiting and starting together](art/fleet-rapid.webp)

| Part | Idle and in use | Pressure and recovery |
| --- | --- | --- |
| Rental cabinet, number wheels, spring indicator and 18 contacts | Dark sockets and 00 before Run. Watch peak on the first contract. At day 91 hour 1 nine green lamps agree with 09 and seven orange switches are up. | At hour 7 all sixteen are ready. Day 100 hour 1 shows nine ready and seven blue switches down. The cooling switches go dark by hour 4. |
| Copper hardware cabinet, side coils and fault shutters | Buy four on the spending cut. Pending contacts remain unlit for service until delivery on day 15. The installed lead remains during an outage. | Day 130 hour 1 has three available and one crossed out. Six rentals make up the shortage by hour 8. The fourth owned host returns on day 133. Repeated with seven bought, six usable and one down on days 152–154 of tank service. |
| Paired cylinders, crank, press bed and interlock | Parked heads at rest. Twelve measured poses make one stroke per hour in Watch peak. The pair stands for two working Pods per lot. The overview slows the visual cycle. | Red for space blocked, amber for starting, green when clear. Running pairs keep moving under partial load. In Rapid, 22 running, 4 waiting and 10 starting become 32 running and 4 waiting. A larger cap clears the last two lots. |
| Crane, cone and tank trays, return cable | The parked tray previews the first request. At hour close the rack presents a sample of the actual shipment. Inspect the order and page through the wells for quantities above six. | On day 91 hour 8 the dock, lamp, magnifier and plan all agree on 16/16. On the tank outage the rack goes from 13/14 to 14/14 while the failed bay is still marked. |
| Billing roll and controls | The green display and printed paper hold the last daily statement between closes. Choosing coverage changes what gets billed. | Switching renewal changes the amount owed at year end without booting another host. Repositioned the printer after rental dials obscured the glass. |

Independent art review covered all four contracts and the host banks in isolation on the actual platform. Verified the sheet bakes against the fixed camera and complete machines. A paused frame stayed fixed. Rewinding restored the same canvas. Tested 1366×768, 1280×760 at 1.25 DPR, 1440×900 at 2 DPR, 390×844 at 2.625 DPR and 360×690 with reduced motion. All 42 scans of the rental area had 11,834 intact pixel blocks each. The sky and floor shared their origin through rotation, motion and resize. Controls on shorter screens require a vertical scroll.

## The teleprinter

[Watch the live platform](recordings/flight-stream.mp4) · [First word](art/stream-first.webp) · [Closing bell](art/stream-cutoff.webp) · [Recovered report](art/stream-last.webp)

Follow one call from the Crews dock. The bright flag follows a half-tile carton only during its own GPU reservation. The lamp at the receiver follows actual deliveries. The four milliseconds between the last send and the last receipt belong to the fiber.

| Part | Observed on the platform |
| --- | --- |
| Gantry, tubes and teleprinter | Idle bed and blank tubes before dispatch. The sheet rises as tokens arrive. Report 1 finishes at 1,656 ms and the printer winds the same page through the guide, leaving its heading above the rollers. A truncated report keeps its partial page raised. In shift 4 at 6,144 ms switch between chat 11 at 16/24 and chat 12 at 1/24. At 6,304 chat 12 has 23. At 6,305 its cone appears. Opening the magnifier before completion shows that call’s journal. [Live printer replay](recordings/token-printer-return.mp4) |
| Cone, tanks and lift | A chat returns one cone. A report returns five or nine tanks. In shift 2 at close report 9 has 16/180 and no load. Add one slot to see all nine tanks at 7,823. Undo restores the paper. Count dense stacks from the slip. The rear tanks can overlap at minimum zoom. |
| Node.js and fiber | First request enters at 104, leaves at 144 and reaches the queue at 148. With both filters refusing a shape, the flap ejects it at Node.js. Accepted jobs light the queue cable. Return pulses sample actual sends at up to twelve intermediate instants per stream. The counter includes every arrival. |
| RabbitMQ A and B | Direct pickup, waiting cartons behind report 5, a stopped line with no GPU and recovery after renting B. Checked 11,999 → 12,000 → 11,999. Depth stays 3 on the late A queue and 9 on unstaffed B. Closing slips caused extra admissions before the fix. Control room’s empty express service also keeps three. Checked 3,502 earlier depth samples, including retries. |
| GPU fans, sockets, lift, jaws and flags | In shift 1 the first carton seats at 152, the mint decoder lights at 452, the crew receives at 468, the jaw releases at 1,652 with 99/100 at the crew, and the next carton arrives at 1,656 as the crew gets token 100. Checked forward and backward on desktop and two phones. The fans stop when idle. Traced all four occupied sockets at 560 in rehearsal. The inner flags clear adjacent progress lights. |
| Fault and recovery | Empty steel plates are unleased. A crossed contact marks a paid failed slot. With the outage, two leased slots leave one active. The third shift restores the machine on remeasurement. This workload has no mid-shift repair. |

An independent reviewer replayed all four shifts in Chromium. Compared paused and moving frames, Undo, backward seeks, rotation and resize at DPR 1.25, 2 and 2.625. Across 54 dock captures, all 319,518 sampled multi-pixel blocks were uniform and the sky shared the floor’s origin. Repeating First from Queue and GPU restored identical canvas pixels on all four devices, including reduced motion. The incident jump separately highlights the missed deadline. GPU checks covered 83,249 two-by-two blocks across four occupied bays, rotation, resize and reduced motion with zero splits. These are emulated displays. Short screens can scroll to the lower dials.

## Moving the fin worker

[Watch the platform](recordings/fin-worker.mp4) · [Lift the fixture](art/fin-move.webp) · [Press](art/fin-press.webp) · [Roof](art/fin-local.webp) · [Retry](art/fin-retry.webp)

The Control room has two kinds of blue fin. The pair with a ceramic handle is a tool. The smaller pair on a moving tray is a customer's work. The inspector followed these separately through every shift. The older study below predates the movable tool and the call meter.

| Piece | What we observed in play |
| --- | --- |
| Blue fixture, slide rails and roof | At rest the empty seat shows its guides. Grabbing the tool leaves the rails empty and lights the destination. The tool stays above cables and controls during the drag. Release on the other seat, drop outside, cancel on touch or press Escape. On a successful move the same ticket stays selected. Verified in both directions at 1× and 2× CPU. |
| RabbitMQ and fiber | Fin #12 waits behind other requests at 10,162 ms. After pickup at 11,166 the signal crosses the cable before the tray rises on Celery at 11,170. One mint rim survives that handoff. In the third shift the top shelf keeps all three capsules if no worker serves Fast. Fitting that worker starts the line. |
| Enamel trays, Celery inlet, shoe and discharge | Follow the red cone, silver nozzle and green tank individually, including simultaneous arrivals. The shoe uses the selected check’s slot clock. The ivory capsule waits behind the striped catch on refusal. A review roll, spanner and stamped file distinguish the request, tool call and publication. Reduced motion holds the jaws high enough to see the tool. A common press still presents one active slot at a time. |
| Node.js carrier and local press | Folded blue fins leave the outer guide, wait for a CPU and pass under the shoe twice. With adjacent fins visible at 10,250 ms only the selected tray has a mint edge. A second 100-token charge at 10,386 stays on the roof through the save. |
| Provider tubes, amber strip and Fast catch | No calls leave the tubes dark. At 130 ms in the four-worker build three tubes glow and the fourth worker waits. At 856 all three go dark but the strip retains its last segment. At 876 one comes back and the barrier clears. In the fourth shift two tubes can stay lit through a crash. The last amber tick is tiny on phones. Tap the countdown to see the exact boundary. The one- and two-tube versions have bake coverage only. |
| Crew dock, SQL drawer and stamps | The 38 ms missing-ID answer stays on the dock through the insert at 74. The 422 ms reply updates the flag. A 656 ms crash drops the two temporary stamps. With durable storage both pins stay up through the 1,156 ms pickup. A loss keeps the earlier bill and the crew’s last reply. |
| Redis cabinet | Empty before fitting and cabling. The resident record stays in place during repeated reads. Each check spends 200 instead of 400 tokens. The same occupied interval remains visible. No outage in this workload. |

The three new sheet verifiers passed. On Chromium at 1366×768, 1440×900, 390×844 and 360×780 the moving and held scenes shared the sky’s physical pixel grid at DPR 1.25, 1.5, 2.625 and 3. The 50 captures included resize, rotation, reduced motion, both worker positions and a return to exactly the same press pose after rewinding. All 19,353,314 sampled blocks had uniform color and the stationary opaque pixels matched the source canvas. Additional gestures at 320×568 worked. Short screens can require scrolling to reach the SQL shelf. These are emulated phone views.

## One review at the desk

[Platform replay](recordings/job-tracking.mp4) · [Missing ID](art/job-miss.webp) · [Full provider](art/job-stop.webp) · [Surviving checkpoints on phone](art/job-checks.webp)

| Part | Evidence in Control room | What remains |
| --- | --- | --- |
| Crew dock, brass number tubes, relay and paper lift | Before issue the tubes are dark. A numbered ID raises the thin ticket. A GET raises the lower crosshead while the upper sign retains the last reply. The failure cross stayed visible when the next poll started at 138 ms and changed to a chevron at 262 ms. Both posts bolt onto the dock. [Live sign replay](recordings/crew-sign-relay.mp4) | At phone zoom the lifted crosshead can look like an underline in a still frame. The physical sign has two digits. The text retains the full key. |
| Cone, nozzle and tank, Node.js local worker | Three half-tile parts ride the opening lift. An empty roof socket accepts a second press. A fin waits at 208 ms and starts a 40 ms local batch at 212. Other clients can still be registering and polling. | The individual GET waits are easier to separate in the trace. |
| RabbitMQ, lane sockets and return | An unstaffed round socket leaves three capsules waiting. A staffed lane clears them. Confirmation at pickup loses two jobs. Late confirmation and retries bring them back after a 500 ms hold, with another 4 ms to reach the press. | Job and broker delivery numbers can differ. Track keeps the submission number. |
| Celery shoe, inlet tray, outlet, slot lights and alarm | The nickel shoe contacts the tray for about 167 ms of screen time on the first short stroke at 1×, up from 20 ms. Saw idle, one carton, concurrent heads, the striped provider stop, crash and normal work again. At 656 ms slot 0 loses delivery 13. Debris now stays clear of 21 on slot 1. Checked simultaneous work on [Dispatch](http://localhost:5173/tutorial?lesson=kits/dispatch/1) too. | One moving die can represent several busy slots. The diamond and round socket lights carry the count. |
| PostgreSQL drawer and checkpoint flags | On a first-byte ID, the 30 ms lookup finds no record. The shelf stays empty at 38. The row arrives at 74. A second miss leaves the first row alone. A normal hit raises a copy in Blueprint depot and the tutorial. The contacts follow each recorded check. Two flags stay latched in SQL through the tank interruption. In RAM both darken and swing down. [Live flag replay](recordings/checkpoint-flags.mp4) | Flags show the tracked review. The other jobs still use the same drawer. The third lowered RAM foot blends into the orange socket at phone zoom. |
| Redis claw and context | Empty before wiring. Shared teal record remains in the bay as a copy leaves at 74 ms. Rewinding to 75 restores the same claw and copy. | Coincident reads share the claw. No independent Redis outage, eviction or update was exercised. |

Replayed at 1366 × 768, 1280 × 760, 1440 × 900, 390 × 844 and 360 × 690. Additional short phone runs covered 320 × 568 and 360 × 640. At DPR 1, 1.25, 2, 2.625 and 3 the sky and deck stayed in phase. The dock sample covered 703,740 art pixels across 88 captures, with zero split blocks in motion, at rest, with reduced motion and after resizing. Rewinding through the failed GET restored identical canvases at all six sampled sizes. The four sprite bakes verified. Independent checks at 320 × 568 and 360 × 640 required scrolling to see SQL, as did short landscape views. Phone checks used browser emulation. No new-player study yet.

## The shared stamp press

[Full platform replay](recordings/relay-press.mp4) · [Replica preview](art/relay-replicas.webp) · [Deadline](art/relay-queue.webp) · [Stamping](art/relay-seal.webp) · [Returned Sky parts](art/relay-sky.webp)

| Component | Evidence from the platform |
| --- | --- |
| East host, public reader and private die | Before boot the private dies sit folded with dull bars. By 1,920 ms the twin bars are lit. The blue readers and plum heads move on their own CPU reservations. The red rim identifies the refusing slot even when the other service is taking work. A third reader moves the dies without changing ownership. All 137 prior rack poses kept their pixels and pivots. |
| Editions cap, eccentric wheel, yoke and paper feed | An empty socket has no cap. A cold press is dark. A wired but idle press rests raised. The crank drives the head down and locks the strip at contact. Watch a single Group 1 check or rewind Group 51 through 2,930 ms. Reduced motion holds a loaded pose through service. Under load the counter shows one complete turn at a time. Each small die still has its own clock. |
| Intake, queue trays and three lenses | Missing wiring skips the service. One connected die reaches 34.25% on the third shift. The red refusal, amber wait and ongoing work can coexist. The mint lamp follows a selected turn. With two dies the local wire keeps moving during the WAN cut and West outage and the shift reaches 97.68%. A refused ticket gets no stroke. |
| Crew ticket, return wire and dock | On the last shift the West trip can recover while East still queues. Rewind group 5 to the first waiting millisecond, then compare its refusal with its 38.73 ms delivery. The return lights travel back to the crew, the lift rises with Sky parts and the selected read survives Undo. |
| Blade targets and rack wiring | Tap a die to visit its owner. A horizontal drag previews the actual placement. Cancel leaves the build alone. Arrow edits retain focus on the service. At zero it moves to the machine. Fiber restores the whole chassis as the cable target. All 60 final touch and mouse taps chose the intended service, including 18 during playback. At 320 px some blade targets are only nine CSS pixels wide. Four of 30 nearby probes reached the chassis. Keep the large machine controls in reach. |

The animation reviewer saw a second Pod take over partway through its stroke. The shared counter now selects non-overlapping reservations. During Watch it leaves room for the chosen ticket’s entire turn. In four builds covering 12,227 reservations, all selected midpoints matched. The six-slot East layout went from 5,264 mid-turn handovers to zero. A separate book and stock workload checked Pod replacement. Work ends at eviction even if the failure receipt has yet to reach the caller.

On the final build, 107 captures included 25 moving frames at 320 × 568, 390 × 844, 812 × 375, 1366 × 768 and 1440 × 900. The sky and platform shared a grid throughout pause, resume, rewind and resize. All 6,901,217 unoccluded opaque samples matched the native canvas in 82 held frames. No 2 × 2 block split. The 320 px receipt wraps to two lines without shifting the rack. Phones used touch emulation. Small screens may need scrolling to reach the lower controls.

## The crew address clock

[Full platform replay](recordings/mission-entrances.mp4) · [Blocked](art/relay-shut.webp) · [Delivered](art/relay-lift.webp) · [East at capacity](art/relay-refusal.webp) · [Landscape](art/relay-landscape.webp)

| Part | Observed on the platform | Limit or remaining question |
| --- | --- | --- |
| Public semaphore, enamel letter and lamp | At idle both sites have a raised arm. The crew’s W or E matches the lit entrance. At 4,999 ms West is mint. From 5,000 to 5,010 the seven red poses lower the arm. It stays down at 5,014.29, then rises after repair. A power loss blacks out the letter. | The original bracket floated above a dead host. The revised model bolts to the shoulder and clears all six slots. The full bake and assembled glyphs agree. Both signs open the correct rack. |
| Address shutter, dial and alarm | Closed before demand. A fresh answer sets W or E. Reuse drains the same dial. Group 32 keeps a red W through four failed reads. At three seconds the shutter falls between reads. At zero it stays closed. | The full name and remaining time stay below the dock. Each group shares a cache. There are no individual customer histories here. |
| DNS receiver, contact and tuning arm | At rest between bursts. The feed lights at issue, swings and returns. Closely spaced lookups share a 440 ms screen stroke. Reading a saved address cannot start it. Fresh East restores service during the West cut. | The lamp for no available destination and recovery was checked with a synthetic outage. Both entrances never fail together in this playthrough. DNS has no queue or overload rule. |
| Crane, ticket pockets, lift and Sky parts | Following the group keeps other replies off its lift. The dock stays down through the blocked reads. East sends back the cone and nozzle. Both retract before the next dispatch. Leaving the trace restores shared traffic. | While following, the dish, cable lights, bursts and loss counts also belong to that group. The last copy arrived at 8,462.22 ms. The bed starts rising by 8,463.17, is midway at 8,464.48 and settles at 8,467.22. A manual Result seek shows the delivered parts immediately. |
| West rack and public cable | At 5,000 ms a split jacket leaves a working blue Pod. A regional outage in the next shift removes the top at 10,000. A flat boot lid appears at 15,000. The second shift ends during boot. In the longer fourth shift the letter stays dark at 22,400, lights with starting mounts at 23,000 and has working Pods at 26,000. | The public and private paths fail independently. |
| East rack, waiting trays and refusal spark | The idle rack fills. Read #492 is refused at 5,264 ms with one Pod per entrance. The open mint signal and red refusal rim coexist. The physical waiting stack still shows other work. In the overview the counter reaches 340 at 15,750 and stays clear of the clock. A second East Pod raises service to 95.53%. | Rechecked the same counter on Launch control and the blocked uplink. A simultaneous loss and pending sidecar was not observed. |
| WAN repeater, Editions and shared host | Two active banks at 2,040 ms. Red contacts at 8,275. Green and moving again at 9,300. East’s local wire survives. In the final shift an independent two-Pod run saw concurrent refusals at East and Editions at 14,000. | The [shared press](#the-shared-stamp-press) now identifies the stamp slots. The loss count sits beside its intake. |

The follow-up review used all four workloads. Compare [a missing stamp route](art/relay-skipped.webp) with [a refused stamp](art/relay-editions.webp) on the same phone. In the former the reply comes back unstamped. In the latter the intake counter belongs to Editions and the red slot sits across the deck on East. The later press and its dies share a plum cap with twin stripes. Group 1 crossed the private circuit in both directions, leaving the public West lamp lit. A bright white head and a cyan reply now follow the same lanes used under load. The clock can cover a short bend in East’s cable. At 360 × 640 and DPR 2.625 a player may need to scroll past the dock to reach both gates. The landscape strip stays in reach during the scroll. The final production check covered 52 desktop and phone captures at fractional DPR, with no split pixel blocks or changes to the paused scene. Watch, Pause and Resume held the same origin.

The earlier clock review checked actual play, paused seeks, rewind, resize and reduced motion at 1366 × 768, 1280 × 760, 1440 × 900, 390 × 844 and 360 × 690 with DPR 1, 1.25, 2 and 2.625. In 62 captures the clock region had zero split blocks in 418,996 sampled art pixels. The deck and sky stayed in phase, including after rotation. Direct and stepped visits to the same blocked read produced identical canvases at the four sizes in the rewind check. Both sprite bakes matched the stored artwork. Phone tests used emulation. Short landscape screens require scrolling. Human interpretation remains untested.

## The dock receipt

[Watch The new nozzle](recordings/nozzle-receipt.mp4) · [Paused phone](art/nozzle-receipt.webp) · [Store and Clone](art-module-review.md#returning-a-kit)

| Part | Observed in play | Coverage limit |
| --- | --- | --- |
| Gantry, roller bed and receipt | The bed starts with Rae's parts. At 53 ms a cream slip rises from the empty rollers. A dark check and punched edge stay clear of the red posts. The paper retracts before the next dispatch. The five poses and the clickable outline use the same camera. | Compared the on-time and late feeds against the assembled art. |
| Deadline clock | Recessed on time. In [Two owners](art/late-save.webp) it rises on the left guide beside the check as the first late receipt arrives. All three stub pockets can remain busy. Blueprint Depot gives Bo the same signal for the nose cone at 76.5 ms. | Late writes still have the saved parts in the inspector. The dock spills no carton. In a tight burst, use the receipt stepper to hold the pose. |
| Nozzle, cone and stops | The original fins appear on a stale read when Echo skips the save. Empty Echo returns raise two red stops. Clone returns the metal nozzle and red cone at 128 and 193 ms. Rewinding to the receipt clears both sockets. | Inspected with labels covered, in motion, paused and with reduced motion. |
| Ticket pockets and fiber | Each dispatched read leaves a stub while the reply is due. A shut gate clears the stub at the app failure. The platform stays down. Opening the gate restores the check and both deliveries. | Stepped concurrent requests and retries separately in the replay model. No live retry burst in the first lesson. |
| PostgreSQL disk | A write occupies the vault from 13 to 45 ms. In Twelve different kits one lane queues the fourth read for 51 ms. Two lanes restore all 12 deliveries. The return cable carries each result separately. | On a 690 × 360 viewport, scroll to bring the crane and disk back into view after working on Node.js. |

The phone and desktop use the same art. Tested 1× playback, reverse seeks, keyboard pause, touch placement, rotation and densities of 1, 1.25, 2 and 2.625. The first landscape check found 430 mixed pixel blocks under the Resume prompt. Moving that label into the controls left zero in the same sample.

## The interrupted worker

[Launch screenings](scripts/overnight-farm.md) · [Watch all four shifts](recordings/launch-screenings.mp4) · [Sprite bake](../../tools/art/lunar/README.md)

| Part | Observed in play | What to look for |
| --- | --- | --- |
| Processor, lease and key | The CPU flag clears on fitting the twin green GPU. The Job key raises its own flag until the reservation is tolerated. The orange Spot lease flags an outage. The owned lease stays lit. | Bolted switches have separate silhouettes. All 12 positions and warning variants passed the bake check. Only combinations the workload reaches were inspected live. |
| Kubernetes Job | One and three requested stamps, amber blocked, cold start, mint ready, and release. | The wheel issues work. Stamps describe demand. The host rack shows actual placement. |
| RabbitMQ and dispatch cable | Empty ramp, six orders, three waiting, full queue again at the cut, then retry. Pulses cross the blue cable at 1,002 and 13,002 ms in the first and fourth runs respectively. | The broker can requeue an unacknowledged delivery without a return trip from an offline host. |
| Film reel, elevator and GPU printer | The [three loaded printers](art/screening-printers.webp) have green housings, cream feed spools, a moving gate and one amber address lamp. The reels drop out at the cut. Cold heads return before the next loads. | The gate winds with work done in this attempt. Compare the same worker on the folded rack. A purple conveyor on the app rack carries export kits. |
| Screening booth and film strip | The screen stays dark for pending, interrupted and incomplete work. The first three delivered films light it. A rocket leaves the rail and holds above the horizon. Touch the screen to replay the last delivery. | Only a completed, correct render can expose the film. Three simultaneous replies add three to the count and start one projection. Later kit exports leave the picture alone. Reduced motion holds the final frame. |
| Render rack and power | At 5 s the empty rack goes dark. Host boot starts at 8 s and Pod startup at 11 s. At 12 s the scheduler can send again. | At the later cut the first three are already finished. Recovery still takes time, with no interrupted order to replay. |
| Node.js, sidecar and host logger | Two occupied pairs and [one vacant contact](art/pod-spare-slot.webp) at 3,334 ms. Switching to one collector admits the third reader. | An amber rim remains exposed during inspection. One free slot cannot fit the pending pair. |
| Export worker and crew dock | At 20,000 ms the last order sits on the red socket at 99%. With a resident worker it finished at 18,008 ms. | A missed deadline leaves a kit on its actual worker. It no longer creates a second dropped carton at the dock. |

A second reviewer followed the film, export, reader and logger independently on both decks, including a pass without labels. Tap an occupied printer or a reel on the rail. Its delivery ID survives the loss of the physical Pod. **Before**, **Requeue**, **Boot**, **Pod** and **Retry** follow the selected order when those events exist. The controller reports its last poll. Lights on the physical rack show the present occupancy.

**Assigned, ready, working.** On [Six film masters](/campaign?chapter=launch-screenings&goal=1), use a GPU, the key and three Spot Pods. At 11 s all three slots are assigned. At 12 s all three Pods are ready while the reels cross from RabbitMQ. Work starts at 12,004 ms. Film #1’s retry ships at 16,504 ms. Film #4 still has no pickup at close. Switch only to Owned and press **Pickup** on #4. Work starts at 7,004 ms and the second batch ships at 11,504 ms. Checked at desktop and phone widths in Chromium, including the later Spot cut with no retry and [Rae’s kit pickup](/campaign?chapter=assembly-shift&goal=1) at 1,004 ms.

The [sidecar run](art/screening-readers.webp) logs every reply it produces while losing 376 requests. At 3,334 ms the fifth contact has space for one container. The pending reader and sidecar require two. The [last export](art/screening-export.webp) is a different failure. A worker starts work at 18,004 ms with only 1,996 ms left.

Both sizes held the selected film on pause and restored the same pixels when rewound through the cut. Remeasurement used to move the key under a finger after a stamp was pressed. The gesture now ends with the stamp. On a short portrait phone scroll to reach the lower controls. Simultaneous outages and repeat interruption of the same delivery remain unobserved in Campaign.

## The receipt press

[Launch archive](scripts/launch-archive.md#the-launch-count) · [Service floor recording](recordings/receipt-press.mp4) · [Sheet and bake](../../tools/art/lunar/README.md)

| Part | Observed on the live platform |
| --- | --- |
| Crew receipt and SQL row | The direct path changes model 0 at 73.52 and returns a green check at 79.52. Lock pressure on this model leads to refusals, visible at 805. The log route returns an hourglass at 31.38. An independent reviewer verified both enlarged receipts. |
| Paper, feed wheel and vault | Idle at 25. The first append at 25.38 engages the tape before the reply. A gear advances one notch per eight subsequent stamps. With no counter the reel keeps running and the amber label stays visible. A counter alone shows **No log**. |
| Ram, teeth and pennant | With both attached, 116 leave at 1025.38. At 1032.62 there are 118 logged, zero counted. At 1032.64 there are 116 counted and the mint tab is up. Confirmation arrives at 1034.63. No extra carton appears. Reduced motion holds the working pose until commit. |
| Recovery and load | Restoring the counter and replaying the same traffic gives 23 postings. Site A goes dark in Two power cuts at 6001 and is lit again at 12001. In The final countdown four slots leave four builds queued, four encoding and one at S3. Six slots clear all nine. The first stamp batch contains 121 on that workload. |

At 1280 × 760 and 1440 × 900 plus 390 × 844 and 360 × 690 emulated phones, the reader and sky shared a physical grid at DPR 1.25, 2 and 2.625. All 5,544 sampled blocks around the mount stayed uniform during motion, on pause and after resize or rotation. Returning to 1024 from 1028 reproduced the same floor canvas on all four. The bake checks 90 feed and press combinations. No counter crash or overload was induced. Only committed batches have a recorded press stroke.

## The fifth disk

The [drive journal](../../app/src/lib/pallet/works/disk-bank.ts) follows the storage and migration reservations for every disk, including requests outside the sampled customer story. The two views share the [drive frames](../../app/src/lib/pallet/works/owner-floor.ts). The first source sits at the clockwise end of the first arc, on the right. The other three follow clockwise.

| Part | Observed on the live platform |
| --- | --- |
| Drum, sector and two heads | At rest both heads retract. At 1204 in An early launch with the faster snapshot, four mint read heads and one coral write head engage. Advancing to 1208 moves the mechanism. Reduced motion holds the engaged pose and retains all five queue flags. |
| Queue flags | In Moving day, tap the center disk twice to catch the wait at 1122 and its release at 1142. At the faster rate, 1022–2892 is one continuous backlog. After a verified switch at 8 s, 8008–8022 shows a queued read on that same disk. The last wait wraps to the first. |
| Address rail, grips and number plates | Each fixed tooth points clockwise. The folded cyan lever stays at the start. The orange handle lifts at the selected stop. Grab the cap, stem or foot and drag the same distance. All four slots reached 20% on phone and desktop. A brass bracket stays around the selected stamp. |
| Lookup ticket and blueprint | G1, kp. At 104 the ticket crosses the pin. At 108 it reaches D5. The blue plan crosses the pin again at 124 and the trip ends at 128. The same k9 sample uses D5 at 50% and D1 at 20%. The address stays fixed. |
| Transfer pallet and rollers | G3, k6. The pallet leaves D4 at 1014, [rounds the center shaft at 1018](art/moving-blueprint.webp) and reaches the D5 apron at 1022. At 1032 the copy lands and both dials show v2. A concurrent lookup waits at D4. Reduced motion holds the two contact poses. |
| Replay motor and rejection | At 3000, 60/188 rows have landed. Replay cannot start. No second pallet appears. By 8000 a switch really sends reads to the unverified owner. Setting Replay to 9000 sends v10 and the dial changes at 9032. Both show v11 at 9112. |
| Dials, shelves and client | [Map](art/stale-blueprint.webp) and [service floor](art/blueprint-shelves.webp) at 8030. D4 holds v9. D5 serves v2 in amber, then gets a red receipt. Rae records 8/9 happy visits. At close D5 has v31. The old D4 dial is muted and the earlier receipt still says v2. A verified 8 s handoff delivers v9 at 8030. |
| Sustained load | G4 with half of each range, 12 rows per tick and commands at 3/4/5 s. Replay saw only 197/421 rows. The queue flag remained up at close. Twelve recurring reads had no delivery before close. A fresh run with four 20% cuts restored service. No disk outage was injected. |

The [map atlas](../../tools/art/lunar/owner-map.js) and the [shared drives](../../tools/art/lunar/bake-owner-drive.mjs) passed reverse draw verification. At 1280×760, 1440×900, 390×844 and 360×690, all 46 samples of the map used square, uniform blocks aligned with the sky. Each sampled 11,760 art pixels around the spindle. Dials, heads, raised flags and the moving pallet restored identical canvas pixels after seeking 1018 → 1122 → 1018. The separate service pass checked 2,208 blocks around the old disk in 25 captures. The same artwork served DPR 1.25, 2 and 2.625. Rotating to 844×390 brought the map and command result into view. Short screens can need a scroll to the last row or to compare shelves with the full goal open.

## Assembly shift

[Watch the four workloads](recordings/assembly-shift.mp4) · [Kai in RabbitMQ](art/assembly-queue.webp) · [Kai on the press](art/assembly-press.webp) · [Compact host at the same instant](art/assembly-floor.webp) · [Workload checks](scripts/assembly-shift.md#why-keep-these-four-goals)

With the labels hidden, a second reviewer followed the third carton at 1× on desktop and phone. The first version made a delivery look like an empty press. The revised bed retains a paper receipt. In the third workload with ten narrow Pods, four presses now have slips and six are untouched. Rae gets the only coral slip. The color draws attention, and the selected order explains the lateness.

| Hardware | Observed motion | Load, failure and recovery |
| --- | --- | --- |
| Assembler controller and H1 | A cold head sits low. At 1,000 ms the rim encloses one ready worker and its extension blades. Drag across H1 to change the size of every reservation. Drag across the controller to change their number. | At 10 × 4, two Pods run and eight remain amber. The two vacant sockets are too small together. Requesting 10 × 1 fills all ten. Checked touch, mouse, keyboard and Undo. The controller's final stamp could still latch more distinctly. |
| RabbitMQ rollers, gate and cable | Tap the housing to cycle waiting cartons. The brass tab follows one carton through a full belt. Two gates lift together at 6,004 ms. The cartons sink behind the lip by 6,007. At 6,008 the tape emerges at H1. | Checked two departures leaving six on the belt and two emptying it. Fixed a second copy visible at pickup. A single cable pulse reads as a batch. The moving count gives its size. Reduced motion uses seated poses. |
| Press, die, pilot collars and load | Each half-tile carton rides a nickel shoe. A five-part manifest produces five strokes and five sill lights. The open head and its supporting blades share service progress. The compact shoe has three pixels of travel. | A job left in the press at close keeps its carton and red rim. At four two-slot Pods the final kit needs 152 ms. Five such Pods clear the convoy. Checked both decks at the same instant and after rewind. |
| Paper slip and sill lamps | A completed delivery leaves its slip until the next pickup. The fifth lamp lights with it. The stamp uses mint for timely and coral for late. During the next cable crossing the former slip keeps its own colors. The incoming pilot collars wait for pickup. | Checked the correct proof in 5,496 slot observations over the four workloads, forward and reverse. An interrupted reservation cannot print a slip. Verified retries and mismatched contents in the model. Neither occurs on these four floors. |

The [rack bake](../../tools/art/lunar/bake-pod-rack.mjs) verified against its atlas and manifest. Compared the press and fiber with the sky at 1280 × 760, 1440 × 900, 390 × 844 and 360 × 690, including rotation, resize, pause and rewind. A 55 × 66 art-pixel sample on the press at 1,550 ms changed zero physical pixels on pause and return, and 2,420 after resuming at DPR 1.25 and 2.625. Phone checks used Chromium emulation. The separate GPU press still rendered its original violet head and finished six film masters.

## Launch control

[Watch the shift](recordings/launch-control.mp4) · [Busy socket](art/reader-refusal.webp) · [Second reader](art/reader-selection.webp) · [Outage](art/reader-outage.webp) · [Peak](art/reader-peak.webp)

| Equipment | What we watched on the platform |
| --- | --- |
| Crew dock, fiber and Sky v1 | The dock sends one ticket. Inspecting read 40 after repair shows the 2,260 ms request and 2,279.36 ms result with nose cone, fins and nozzle. The compact rack uses the selected transfer during service. An unaddressed read sends no packet. |
| Node.js controller, stamp row and two switches | Empty sockets, reserved, pending and ready dies share one projection. Drag one to two, then two to four. The placement lever changes Pack to Spread. The dial exposes the cap on Follow load. Four base and a cap of four leave no headroom. |
| Reader shutter, impeller, lift and slip | A reviewer tracking bare machines lost the old rotor under the carton. The brass rotor now sits beside the opening. The shutter covers a starting reader. At 2,012 ms tap either active socket. Only that reader lights its ivory pilot. A refusal marks its socket red without lifting another pallet. The idle rotor parks and reduced motion holds a working pose. |
| H1, H2 and power taps | At 6,000 ms on the host cut H1 is dark and H2’s lead turns amber. At 9,210 ms the two new readers are still closed. At 10,040 ms they serve traffic. With both supplies on A the wider cut disables both. The B tap keeps H2 available. On final clearance watch H1 reopen at 19 s and serve at 20,040 ms. |
| Timer, demand bars and lease strip | Shift both tabs with a finger, mouse or arrows. In the 320/s surge the hosts split 2,920 reads evenly when warm. A 4–16 s lease routes 1,280 to H2. Two are interrupted when it shuts down. The next shift shows two paid spans separated by idle hardware. |

The same rack sheet works beside a worker in Launch screenings. The earlier 94 rack cells and 12 switch poses retain their pixels. The open reader has a shutter, rotor and pilot. During a close-up the impeller makes one additional revolution over the measured service interval and returns to its running phase. The compact mount shares the transfer head. Check both when changing the ½-tile slip. A keyboard focus ring or mouse hover belongs on the native rails. A CSS diamond previously softened the pixels under the pointer.

## Launch archive

[Integrated recording](recordings/launch-archive.mp4) · [Crew receipt](art/archive-claim.webp) · [Saved master](art/archive-master.webp) · [Phone](art/archive-phone.webp)

| Equipment or part | What the independent review saw |
| --- | --- |
| Transfer handle, trays and mounting plates | Tried both detents, missing receiver and recovery with a fitted worker. A porcelain handle moves between copper contacts. The amber dog rises when the receiver is missing. A tray can land on the route button or the actual queue plinth. Checked touch, drag, keyboard, Undo and reload. |
| Launch crane, lift and paper rollers | Model 265 leaves at 2,750 ms. The inline return raises a rocket at 3,039.27 ms. With RabbitMQ an amber paper claim rises at 2,773.86 ms and stays up through worker confirmation. Rewinding to 2,769 clears it, including the corner over the stanchion. Later replies cannot print in the selected seat. |
| Node.js A and B, app cables | Model 67 waits from 2,764 to 2,981.27 ms on A. Follow the blocker to see the inline build. Tested the site loss, both hosts working and power restoration. The primary, replica and cache indicators follow the equipment in the cut. Managed storage and workers stay up. |
| RabbitMQ head, belt and cartons | No worker leaves eight waiting on the first shift. At [the burst close](art/archive-queue.webp), eight wait while two are still encoding. Four slots bring 70/72 to storage. A receipt alone never lights the storage bed. |
| FFmpeg reels, clamp, shoe and slot lamps | Idle, pickup, concurrent cartons, saturation and release observed. The shoe carries the carton through the 3,009.86–3,013.86 ms crossing. Reduced motion holds the head at centre. The two lamps still read as a strip on some small screens. |
| S3 shutter, elevator and rocket | The bed remains empty for a selected pending build. Model 265 rises at 3,063.86 ms. Confirmation reaches the worker at 3,065.86. Switching between 605 and 736 at the same instant distinguishes a pending job from a stored master. Verified forward, paused, reverse and resized views. No storage outage was injected. |
| Blueprint, download, stamp and receipt press | Watched Redis miss, CDN response, contended counter, Kafka alone and ClickHouse catching up. The miss at 5,949.06 ms precedes the failed read at the 6,000 ms cut. First stamp and First batch open the corresponding service mechanism. See [the press](#the-receipt-press) for its individual poses. |

## Coverage

I sampled all 17 [Campaign](../../app/src/lib/pallet/works/course.ts) chapters on localhost in fresh Chromium at 1320 × 810, DPR 1. I watched Kit service and Two launch sites at 1×, then used paused seeks and compared selected frames with seed 7143 measurements. Kit service, Two launch sites and Launch uplink also ran at 390 × 844, DPR 2.625. After resizing, all 17,375 sampled 2 × 2 pixel blocks on the replica matched internally. Seeking away and back reproduced the server at 12 and replica at 76. A few background stars differed outside the replica. Reduced motion held a readable apply pose at 76 and retained the cut at 95.

This covers selected [service floor](../../app/src/lib/pallet/works/floor.ts) poses. The phone check covered three chapters. Continuous motion, reduced motion, simultaneous loads, failures and rewind were sampled selectively. I did not inspect every orientation, optional fitting, Workshop-only skin, source mesh or individual cross-section. Recognition judgments are one reviewer’s observations.
