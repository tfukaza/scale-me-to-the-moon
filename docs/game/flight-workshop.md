# The v0.3 campaign

Choose **Play campaign** on the title screen or [open the floor](http://127.0.0.1:5197/campaign). The opening order is a nozzle replacement. One loaded pallet arrives at 0 ms. Empty ones follow at 75 and 140 ms. The crew needs a receipt and two copies of the revised kit. Each has its own 80 ms deadline.

## Playing the floor

- Tap a cable socket and its highlighted destination, or drag between machines. The length of the drawn fiber has no effect on latency.
- On the opening Node.js platform, fit Store beside the loaded pallet and Clone beside the empty one. Drag a part onto the machine or tap the part and the bay in either order. With focus on the machine, a number key picks the matching part. Tap the shared front gate to block or restore replies. A machine can store a part even when the reply never reaches the crew.
- Adjust a lane with **−** and **+**. At [Dispatch](http://127.0.0.1:5197/campaign?chapter=dispatch), each part under RabbitMQ is one turn in the repeating pickup order. Tap it to exchange the tank and nozzle. The split red band marks urgent jobs. Routine jobs have a solid teal band.
- Use **Run** to follow the work or **Finish** to see the outcome. Tap the pallet to compare the order, the delivery and, when available, the stored input. A cross marks the observed miss. Trace the shipment to find its cause.
- Tap a machine for its other sockets. **How it works** explains the selected control. **Alt** or the layers button shows fitted settings.
- Tap the crosshair to see every target. Each square beside the goal represents one check. The receipt button shows events through the current replay position. Open **Review run** or **Why it worked** below the floor for a breakdown and comparisons with the previous build.
- Continue from the same board after a reload. **Starter** only resets the current layout and **Undo** restores it. On the same equipment, the next goal inherits the last placement unless you already tried that goal. The browser stores progress under `moon-rocket-campaign-v1`. When storage is blocked, play continues in the current tab.

| Rank | Chapters | Goals | A decision to observe |
| --- | ---: | ---: | --- |
| New Grad | 19 | 36 | Does the writer see the latest kit when other reads come from a replica? |
| Junior | 25 | 52 | Should popular parts be copied to every box before pickup or assembled when requested? |
| Senior | 6 | 15 | Can the encoders finish every acknowledged package before closing while the site keeps serving reads? |
| Staff | 6 | 13 | Which checkpoints survive a crash, and when can the crew observe that recovery? |

Complete the 116 required goals in any order. **Chapters** can return to the first unfinished one. Optional shifts and practice labs do not increase this count. **Scenarios** and **Play Tutorial** on the title screen still open the earlier game with separate saves.

## How much text belongs on the floor?

The first view keeps the order, the goal and the tools together. In [Landing day on a phone](art/landing-day-trace.png), three checks passed and the delivery deadline failed. Tap **Trace**. The clock rewinds from 6,000 ms to 1,088 ms. The crew stays marked and the ticket still reads “Crew 3 · 88 ms late.” Open the receipt to see that all ten launches arrived and the request took 288 ms in total. A missing launch calls for a different fix.

| Board and state | Earlier screen | Revised screen |
| --- | ---: | ---: |
| The new nozzle, before Run | 50 | 27 |
| Landing day, starter failure | 73 | 41 |
| The final countdown, starter failure | 62 | 30 |

Counts compare the campaign with `587eb65` in a fresh browser. They include the whole page, even below the fold, and count space-separated words containing letters. Hidden explanations and numbers alone are excluded. On a 390 × 844 phone the factory in Landing day starts 104 pixels higher. The remaining playtest question is whether a new player can find the copy budget, identify a late box and choose a repair without prompting.

## Reading the floor at 1×

[Watch the 16-second comparison](recordings/pace-comparison.mp4). Both sides start together with the same winning build. Watch the first six seconds of **The new nozzle**, then the first ten seconds of **Landing day**. In the opener, follow the loaded pallet to PostgreSQL and the acknowledgement back to the launch dock. On Landing day, follow a receipt through RabbitMQ and Celery into the crew boxes before the first crew arrives.

The original replay fit most runs into 8.5 seconds. A 4 ms fiber crossing in a six-second workload took 5.7 ms on screen. At 60 Hz, the crossing could fall entirely between frames. The revised 1× gives a complete opening crossing about 320 ms. The individual machines still share the same playhead.

| Winning build | Simulated duration | Previous first full hop on screen | Revised first full hop | Revised run at 1× |
| --- | ---: | ---: | ---: | ---: |
| The new nozzle | 228 ms | 149 ms | 320 ms | 18.24 s |
| Edge CDN, goal 2 | 356 ms | 96 ms | 320 ms | 21.26 s |
| Landing day | 6 s | 5.7 ms | 320 ms | 24 s |
| Video site, goal 6 | 30 s | 1.1 ms | 320 ms | 24 s |

Short runs play at a steady pace. Longer runs give the first complete trip on each route and the first short request more time. **»** beside the simulated time means the replay is moving faster between those detailed stretches. Compare latency using the printed milliseconds. A fading trace shows where a fast burst just went. Simultaneous requests stay simultaneous, so pause and use the arrows beside the ticket to step between deliveries. The tray selector inside the magnified view shows more items in the same delivery. Changing playback speed scales the same sequence. **Finish** still jumps straight to the outcome. Calendar boards retain 250 ms per simulated day.

The [pacing test](../../app/src/lib/pallet/works/__tests__/replay-pace.test.ts) exercises a starter and a passing design for each of 116 goals. Among the 208 non-calendar recordings with a complete fiber hop, 116 previously gave the first hop less than one 60 Hz frame. All 208 now give it at least 250 ms. The tradeoff is more viewing time. The average non-calendar replay rose from 8.5 to 20.9 seconds, with a ceiling of 24 seconds at 1×. These are playback measurements. A useful human playtest is whether a new player can point to the first write, the acknowledgement and a subsequent clone without pausing.

## Building on Node.js

### Route by a part stamp

[Play Two owners](http://127.0.0.1:5197/campaign?chapter=sharding) or [watch the 28-second build](recordings/filter-router.mp4). Eight saves arrive in a burst. Four empty pallets then ask for the latest kits. Every request has 72 ms.

![The Filter reads a nose cone stamp and sends its result across the short lead to the Router](art/filter-router.png)

1. Fit a Router in the free bay on Node.js. Attach PostgreSQL B to the platform using its fiber jack. Both disks are ready, but A still gets all the traffic.
2. Tap the Filter's output and then the Router. Set the nose cone and capsule on the **loaded** row. Run it. The save reached B, but a later empty pallet went to A. The receipt shows the two owners.
3. Set the same two stamps on the **empty** row and replay. Watch the outline jump to the stamp being read, the signal travel between machines and the selected Router arm rise. Follow the outgoing fiber to the warehouse.

| Experiment | Correct within 72 ms |
| --- | ---: |
| Both disks, matching stamps, Filter unplugged | 2/12 |
| Nose cone and capsule to B only on saves | 9/12 |
| Opposite partitions on saves and lookups | 8/12 |
| Any two families to B for both saves and lookups | 12/12 |

[Watch the 18-second phone replay](recordings/reverse-lead.mp4). Swap the two machines by dragging one onto the other or tapping both in turn. The lead stays on the deck. The same split now delivers only **2/12** on time. The red jack marks the wrong end of the lead. Tap the new Filter output and then the Router to reverse the lead. Both orientations can deliver **12/12**.

The first late reply arrives at 117 ms, 85 ms after the request. Another kit is already in service by then. **Trace** keeps the nozzle stamp and failed lead from the selected receipt visible while the live machine continues to represent the newer capsule. At 1× the handoff signal travels for 200 ms on screen. It reaches the Router before the database fiber lights up.

There are six winning partitions. Putting everything on one owner is consistent but slow. Balancing the saves alone leaves lookups with no way to find the saved version. The grader checks each returned kit and its deadline.

The layout check covered 13,824 builds. All twelve wins used one Filter connected to one Router, with matching balanced partitions. Old three-setting saves restored the original pair and lead. Previous six-setting saves kept the installed hardware and wiring.

For the first tray, Node.js is occupied from 4 to 9 ms. The two tools share this reservation. The Filter hands its decision to the Router at 6.5 ms and the fiber delivers it at 13 ms. This local lead takes no additional network time. The separate CPU lab below tests the cost of giving each stage its own CPU.

### Route by request type

[The CPU lab](http://127.0.0.1:5197/campaign?chapter=night&goal=1&extra=1) exposes the routing and placement problem after the introductory Store and Clone exercise. Two Node.js hosts share three rented CPUs. Each socket accepts a Filter, an Assembler or an empty slot. The two NGINX Routers handle blueprint searches and direct packages separately. Tap one and then a Node.js platform to add or remove its fiber. A disconnected Router refuses work. Reinstalling it leaves its leads unplugged.

In the first load, two Assemblers on A and a Filter on B serve all six rush orders. Only one of the two maintenance orders returns on time. Move one Assembler to B **and** route packages to both hosts. All eight orders now pass with the same CPU count. In the second load, the order during B's outage changes to a search. Reconsider the Filter's failure domain. This example is useful for checking that a player understands horizontal scaling.

### Connect two modules

[Play Match and assemble](http://127.0.0.1:5197/campaign?chapter=night&goal=3&extra=1) or [watch the earlier 27-second build](recordings/node-platform.mp4). The first search asks for the parts of every rocket that uses cone X. Models 1 and 3 match. Both need their own cone. Inspect the returned tray to check for two cones, a nozzle and a tank.

![A wired Filter and Assembler sharing a Node.js platform](art/node-platform.png)

- Move a CPU by dragging the module between bays or tapping both bays. Occupied bays swap. Local wires stay on their original bays. Undo restores a move in one step.
- Choose **Wire**, then tap a source module and its neighbour. You can also drag from the small jack below a module to the next module. Its green lead passes the matching records along. Connect to the front gate to return a result. Selecting the existing destination unplugs it. Escape cancels.
- The cone and box above NGINX identify its two Routers. Enabling both hosts alternates calls across live destinations. The lit letter shows the actual recipient. An online CPU can still lack the required operation.

| Three CPUs, identical workload | Rush within 112 ms | During outages | What the crew observes |
| --- | ---: | ---: | --- |
| Independent workers on A | 3/5 | 1/2 | The first search returns two blueprint IDs at 48 ms. The crew needs parts. |
| Feed A’s Filter into its Assembler | 4/5 | 2/2 | The parts are correct. Direct packages also occupy the Assembler, so the second search takes 144 ms. |
| Send direct packages only to B | 5/5 | 2/2 | At 40 ms A starts assembling the first search while filtering the second. Both crews get their parts by 112 ms. |

The local connection adds no network hop. Each module still reserves its own CPU for 32 ms. At 620 ms, B is offline. A receives the search at 628 ms, hands the matches directly to the other CPU at 660 ms and finishes assembly at 692 ms. The crew receives the parts at 700 ms.

The opener uses two fixed pallet inputs and a shared gate. All three CPU labs allow local wiring. Their current vocabulary supports a Filter producing matching blueprints and an Assembler consuming those matches. An Assembler emits finished parts, so a loop or a wire into another Filter cannot satisfy this contract. In Two owners either bay takes a Filter or a Router. Duplicate tools are legal. The two bays share one local lead and the original 5 ms reservation. The Junior launch log lets either module feed its neighbour or return its own result. Other boards still use their existing controls.

### Two sources on a Node.js platform

[Build the Junior launch log](http://127.0.0.1:5197/campaign?chapter=celebrity) · [Watch the 31-second playtest](recordings/launch-readers.mp4)

On the first shift, one crew can afford to fetch both workshops directly. Fit Filter in either bay and choose both workshop sizes on the blue strip. Store by launch ID to preserve earlier launches. With no copies to pack and no Clone, the three visits use six database lookups. Carry that build into **Landing day** and only 25% of visits get current receipts in time.

Try packing the small workshops at RabbitMQ, fetching the large workshop with Filter and reading saved boxes with Clone. Tap either module's jack and the front Reply socket to disconnect or reconnect it. Drag one machine onto the other to swap them, or tap the two bays in order. Each lead stays with its bay. A gray strip preserves the selected sizes when Filter is absent or disconnected.

| Change on the indexed board | Observation |
| --- | --- |
| Disconnect Clone | The first crew gets one receipt. Launch #10 is missing. |
| Disconnect Filter instead | Nine arrive. Launch #9 is missing. |
| Reconnect both, then swap the machines | All 48 visits succeed in either layout. Both runs make 96 database lookups. |
| Read the small workshops directly as well | The merge removes 448 duplicates. The database still does 480 lookups and just 12.5% arrive in time. |

The case starts with the receipt submitted by the workshop. At 200 ms the original reaches the ledger. The case keeps that launch in view while the workers copy it. At 800 ms the crew sends an empty request. The first two-source query occupies PostgreSQL from 810 to 830 ms. The two leads light from 834 to 838 ms, then the tray shows #10 from the box and #9 from the workshop. Use the arrows to step between original launches and crew deliveries. Individual copies remain in the event log.

With both leads going to Reply, the tools select data for one batched read. A second identical tool contributes no new source or throughput. The motion on each machine shows its participation in the measured query, including a separate Filter probe when Redis is enabled. There is no extra CPU charge for merging. At 1× the first reply pulse lasts 320 ms on screen. Later pulses can take only 24 ms, so use the tray or pause to inspect them.

In **A workshop doubles**, a previously unused 32-crew selection can carry into the shift. Packing that group as well takes 48 updates against a limit of 40. Fetching it at pickup brings the indexed build to 85.71%. An eight-second Redis copy can miss #11. Purging on each launch clears the shift at 95.24%. The original load and the extra keep separate builds.

### Chaining modules

[Watch the two socket handoffs at 1×](recordings/chain.mp4) · [Compare both orders on Landing day](recordings/launch-chain.mp4)

Drag from the small jack below one machine to the other machine. On touch, tap the jack and then the destination. Leave the last output connected to the front Reply socket. Moving the machines leaves the wires in place. Try **Undo** to compare the same workload with the previous layout.

In **Two owners** a large box carries a write and a slim packet carries a read. In **Match and assemble** the Filter sends the matching blueprints to the Assembler. The measured handoff is instantaneous. The animation follows the same fiber curve as the cable art. A busy Assembler counts the waiting order immediately and stacks its box after the crossing finishes. Neither distance nor screen speed changes the result.

In [Landing day](http://127.0.0.1:5197/campaign?chapter=celebrity&goal=2), each chain fills a ten-receipt tray. The first module loads its results. If the tray is full, the second module passes it through without fetching. Otherwise it reads its own source, merges by launch ID and keeps the newest ten. Only the last jack sends a reply. A loop has no way to return a result.

| Same indexed build, different connections | First delivery | Database lookups | Current within 200 ms |
| --- | ---: | ---: | ---: |
| Both to Reply | 838 ms | 96 | 48 of 48 |
| Filter → Clone → Reply | 908 ms | 96 | 48 of 48 |
| Clone → Filter → Reply | 908 ms | 80 | 32 of 48 |
| Both into each other | No usable delivery | 0 | 0 of 48 |

Follow the first Filter → Clone request. The crew sends it at 800 ms. Filter hands off #9 at 824 ms. The next database request waits 62 ms behind other callers. Clone reads at 890–900 ms and the crew receives the merged tray at 908 ms. The same number of lookups can take longer when one depends on the other.

Reversing the connection cuts 16 lookups. In the final wave the crew box already holds ten receipts, so Filter never fetches #11. **A full tray can still be stale.** In the growth shift, with the 16-crew group packed and Redis purged on launch, Clone first reaches 95.24% while Filter first reaches 90.48%. Neither order is a universal answer.

The first eight handoffs on the indexed board are 800 ms apart on screen at 1×. Each crossing occupies 400 ms of that interval. During compressed repeats the floor finishes one visible crossing before sampling the next parcel. Every handoff remains available with the case arrows, including a partial result whose second lookup misses closing time. Reduced motion shows the parcel at the receiving jack.

The two-bay floor currently supports these input combinations. The opening Store and Clone still handle separate kinds of pallets. A useful follow-up is testing a third bay with a visible, typed input and output before expanding the tool rack.

### Follow a module in service

[The earlier 25-second study](recordings/module-paths.mp4) shows these timings with a separate socket panel. The current platform puts the working tools and waiting parcels on the machine. A white corner marks the CPU responsible for a selected receipt, even if it has started another job.

| Video | Look for |
| --- | --- |
| 0–8 s | Store takes the loaded pallet at 4–9 ms. The app sits idle during the disk write. The return gate opens at 49 ms. At 79 ms the empty pallet goes to Clone. |
| 8–20 s | All three workers start at 8 ms with a second job queued on each. A goes down at 300 ms. Both Assemblers disappear together and the router has no live destination for package 2. |
| 20–25 s | The same outage repeats with one Assembler on each host. B's second CPU takes package 2 at 328 ms and the crew gets it at 368 ms. |

The first CPU lab has six simultaneous calls at 0 ms and one call in each maintenance window, at 320 and 620 ms. Each CPU takes 32 ms per job. Each round trip includes four 4 ms hops. The table uses the same eight requests and 80 ms deadline throughout.

| Package route and placement | Rush on time | Maintenance on time | CPUs |
| --- | ---: | ---: | ---: |
| Packages to A, both Assemblers on A, Filter on B | 6/6 | 1/2 | 3 |
| Add B to the route with just its Filter | 4/6 | 1/2 | 3 |
| Add an Assembler to B as well | 6/6 | 2/2 | 4, over budget |
| Remove one Assembler from A | 6/6 | 2/2 | 3 |

Use **Next lab** to test the design against a different final order. In *The late search*, keeping both Assemblers on B works if A handles searches. A split also works with an Assembler on each host and the Filter on A. In either case, moving a part into an empty second bay preserves its position on the machine and the receipt.

The [module trace](../../app/src/lib/pallet/works/module-trace.ts) reads the original dispatch, CPU reservation and maintenance intervals. It uses the same playhead for the floor and deck. The [browser checks](../../tools/art/lunar/verify-modules.mjs) step through the three replies at 48 ms and verify different serving sockets even though all three timestamps match. A remaining playtest question is whether a new player can distinguish a queued parcel from the white receipt marker without opening the log.

## Moving work between writes and reads

[One test flight](http://127.0.0.1:5197/campaign?chapter=reading-list) and [Landing day](http://127.0.0.1:5197/campaign?chapter=celebrity&goal=2) share the same choice of when to fetch data. RabbitMQ packs selected items on write. Node.js can clone the saved box and add selected items directly on read. A lit strip means the route is connected. The two routes are independent. Leave a part out of both and inspect the gap. Connect it twice and check the extra work.

In New Grad, tap a part or use the + or − on the row to change the whole set. In Junior, each switch groups workshops by reach. The **8×16** switch represents eight workshops of 16 crews each. A single launch at one of those workshops has 16 destinations. The rematch moves one workshop to a 32-crew group. Old cutoff settings still load. You can also try deliberately packing only the largest workshop.

The [earlier 19-second recording](recordings/landing-day.mp4) uses the previous switch controls. It holds the routes fixed and changes the PostgreSQL index. Both runs make 32 updates and 96 database lookups.

| PostgreSQL access | Box rows examined | Slowest copy | Current in 200 ms |
| --- | ---: | ---: | ---: |
| Scan | 7,168 | 170 ms | 2.08% |
| Crew and newest launch | 448 | 330 ms | 100% |

The index saves read work but adds 10 ms per insert in this model. The lift carries ten receipts. Enlarge the case to read their launch numbers across two trays. On a failed run the case shows the first miss, while the floor stays at closing time. **Trace** moves the floor back to that delivery.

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

With the app development server at `http://127.0.0.1:5197`, run these from the repository root. Set `YARD_URL` for another port. The browser runner reads test fixtures from Vite and uses the visible controls to fit parts. It starts with fresh storage and verifies both failure and success at each stop, rank transitions, resume and the ending.

```sh
node tools/art/lunar/verify-campaign.mjs
node tools/art/lunar/verify-campaign.mjs --phone
node tools/art/lunar/verify-modules.mjs
node tools/art/lunar/verify-modules.mjs --phone
node tools/art/lunar/record-pace.mjs platform
node tools/art/lunar/record-pace.mjs router
node tools/art/lunar/record-pace.mjs swap
node tools/art/lunar/record-pace.mjs chain
node tools/art/lunar/bake-platform.mjs --verify
node tools/art/lunar/record-campaign.mjs
node tools/art/lunar/record-fanout.mjs
node tools/art/lunar/record-fanout.mjs chain
```

The workshop recording samples the live renderer at chosen simulation times. The chain recordings use the game clock at 1× with cuts between the builds. The pacing comparison uses the actual Run control with 40 ms browser steps on both sides. To reproduce it, run `node tools/art/lunar/record-pace.mjs before` against a server at the baseline revision `ffca084`. Point the runner at the revised build and use `after`, then `compare`. All three commands use the same recording directory in the study checkout.
