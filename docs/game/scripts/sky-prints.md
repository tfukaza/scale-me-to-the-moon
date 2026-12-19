# Sky prints · Rae changes the fins

[Start the Staff scenario](http://localhost:5173/campaign?chapter=sky-prints&goal=1) · [Watch all seven goals](../recordings/sky-prints.mp4) · [Jump to the fin change](http://localhost:5173/campaign?chapter=sky-prints&goal=4)

After Moonshot, Nova asks the team to run a printing service. Rae owns a rocket called Sky. She saves its blue fins, then changes them to orange while launch crews are printing spares. The player decides where a copy can live, how long to trust it, and what must stay online when the archive loses power. A crew can receive the wrong fins in under 40 ms.

## Follow a part

Select **Fabric** and fill the break between the brass and grey ends. Select the blue fins in the brief to watch Rae’s save. Step through the write in PostgreSQL, then watch the receipt get back to Rae. **Trace** follows a crew. A white pulse carries a key through the cable. A blue or orange pulse returns the drawing that actually came out of the table or the serving Pod’s local cache. The part appears on the receiving machine. Each hop takes 4 ms even when the player extends the cable. The destination replicator can print a physical copy immediately.

```text
save    Rae   → fiber → Node.js → PostgreSQL on A
              ←       ←         ← receipt after commit
                                         └→ asynchronous copy to B

open    crew  → fiber → Node.js → on a miss, read the table
              ←       ←         ← fins from the API’s local copy or table

print   crew  → fiber → Node.js → renderer → on a miss, read the table
              ←       ←         ← fins from the renderer’s local copy or table
```

The server can handle both endpoints. Only the print endpoint calls a renderer. Freshly started Pods have empty caches. The table and standby use separate volumes. Each service can keep a second reader for failover or alternate between two readers. Saves always go to the primary. A missed publication has no background catch-up in this model. A control service chooses placement. It never handles a crew's order.

### When does the standby change?

[Watch the lift and the next read](../recordings/postgres-lift.mp4) · [Pause at the receipt](../art/postgres-lift.webp)

In [Dark archive](http://localhost:5173/campaign?chapter=sky-prints&goal=5), add **Standby +** and give both services a fallback to B. Trace Rae’s orange save. When the receipt reaches her, A already holds orange. The lift on B carries orange past a shelf that still holds blue. Choose **End copy** to see that shelf change. After A loses power, open #1081 and watch a copy of the orange fins come back down B’s lift.

## Split reads between two tables

**Should the standby do work while the primary is healthy?** Try [One hot drawing](http://localhost:5173/campaign?chapter=sky-prints&goal=3). Add an API at 18,5 and a renderer at 18,8. Connect each to the service panel with Fiber. Install **Standby +**. Keep RAM and sharing off. Both tables have the blue fins, but the renderer still asks A for every print. Only 157 of 756 crews get their drawing on time.

1. **Finish** the run. Tap **SQL queue peak**, then **Trace refusal** and **End request**. For print #26, A’s next slot was 94.6 ms away. The request could wait 84.6 ms. A refused the call.
2. Open **Renderer program** from the refusal. The empty **Add reader** socket is selected. Tap B to fit it. **If down B** leaves all normal traffic on A. To replace A instead, select **First A** before tapping B.
3. Turn on **Split reads** and **Deploy + replay**. Follow the same #26 to its end. B sends back blue fins in 80.1 ms round trip. Finish the run. A completed 406 reads and B completed 350. All 756 crews got the right fins for the same 5.20 credits. The API’s opens still went to A.
4. Split the API’s reads too. Now each table handles 378. Advance with A first on both services. All 864 requests pass the fin change. Swap the renderer’s first table and repeat. Tap **1 wrong · Trace**. Print #432 asked for blue at 5,990 ms. This time it reached A as the save was taking effect and received orange in 103.4 ms. Both tables still completed 432 reads each. A fast answer can be too new for the requested revision.
5. Carry the A-first split through **Dark archive**. When A loses power, the ready reader takes every call. Only 1,394 of 2,268 requests succeed. Keep the same hardware and try a one-second renderer cache. All 2,268 succeed for 12.52 credits. A 30-second copy is fast enough but gives 1,700 crews the wrong fins.

Each Pod starts at its own first reader. Only a new table call takes a turn. A RAM hit or a crew joining an in-flight read leaves the next reader unchanged. The Pod receives whatever the chosen table returns, including an old drawing. A reachable table refusing a call does not trigger another attempt.

## Share a read while it is in flight

[Play One hot drawing](http://localhost:5173/campaign?chapter=sky-prints&goal=3) · [Watch the same crew before and after](../recordings/pod-clip.mp4) · [Inspect the clip](http://localhost:5173/gallery#pod-clip)

**How many trips to the archive does one drawing need?** A clip lets several callers on one Pod wait for the same key. It releases them when the table answers. A RAM fitting keeps the answer after that. Each crew has its own deadline, return path and check against the drawing it requested.

1. From the direct start, put a second API at 18,5 and a second renderer at 18,8. Run the shift. The SQL queue reaches six. The two pairs cost 4.20 credits.
2. Open **Pod template**, fit **Share reads** to **API**, and deploy. [Open #42](../art/pod-clip-api.webp) joins #28. It receives blue fins in 29 ms instead of 149.4 ms. The table still gets a flood of print requests.
3. Undo. This time fit the clip to **Renderer** and leave RAM off. Select the renderer at 18,7 during the burst, then tap **Shared**. Print #4 joins #2 at 2,050.73 ms. Their drawing reaches the Pod at 2,072.06 ms. Crew #4 receives its own reply at 2,080.06 ms.
4. Try a 30 s cache instead, then both fittings. Continue to **The wrong fins** with each design. How does a change to Sky affect calls already in progress and crews arriving later?

| Fittings on the same four hosts | Completed table reads | Requests joining a read | RAM hits | Correct and timely |
| --- | ---: | ---: | ---: | ---: |
| None | 405 | 0 | 0 | 157 / 756 |
| API clip | 406 | 25 | 0 | 164 / 756 |
| Renderer clip | 290 | 466 | 0 | 756 / 756 |
| Renderer RAM, 30 s | 62 | 0 | 694 | 756 / 756 |
| Renderer clip and 30 s RAM | 58 | 4 | 694 | 756 / 756 |

A completed table read can still miss the customer deadline. Each Pod has its own clip. Changing the key, moving to another Pod or restarting the process breaks the match. A failed lookup fails all crews still waiting on it. A crew whose own deadline expires leaves the wait. Once the drawing is on the Pod, the replies travel independently.

**Check both directions of a revision mismatch.** With just the renderer clip, 863 of 864 crews get the requested drawing, enough for 99%. Tap **1 wrong · Trace**. [Crew #432](../art/pod-early-revision.webp) ordered blue at 5,990 ms. Rae’s orange edit committed at 6,052.70 ms. The table finished reading at 6,058.06 ms and sent orange. With a 30 s copy, 400 later crews get blue when they ask for orange. One-second copies plus the clip deliver all 864.

**Repeat on a cold Pod.** Use [the two fallback routes](#program-one-service) in Dark archive. At 22,075 ms select the reserved renderer on A, then **Trace host**. Print #2058 takes 80.1 ms via A. Tap its source, fit **Share reads**, then **Deploy + replay**. The [clip closes](../art/pod-clip-phone.webp) while #2058 waits 12.7 ms for #2055. [One orange pulse](../art/pod-clip-wait.webp) returns from A. Crew #2058 receives orange in 51.4 ms. The later RAM hit still takes 38.7 ms. At scale a sampled follower can have an unsampled leader. The ticket says **Shared read** in that case.

**Carry the clip to the launch sites.** With two warm pairs on B and eleven reserved banks, one-second copies still leave 9,888 misses during The broadcast. A 30 s lifetime clears the burst. On the [final 254-host installation](../art/pod-clip-fleet.webp), enabling the renderer clip cuts completed table reads from 467 to 377, with 247 shared requests. Deliveries rise from 177,755 to 179,100 of 179,438 for the same 401.92 credits. Peak completions per second change from 10,511 to 10,508. The difference shows up in missed deadlines.

## Follow the Pod that read the drawing

[Play The wrong fins](http://localhost:5173/campaign?chapter=sky-prints&goal=4) · [Watch print #864](../recordings/pod-read.mp4)

1. Finish the shift and select **400 wrong · Trace**. At **End request**, the crew wants orange and receives blue. Tap the blue source line, select the marked host or press **P**. Renderer Pod 4 used [its 8.8-second-old blue copy](../art/pod-read-blue.webp). The age is measured when the Pod checks RAM.
2. Tap **RAM 30 s** twice to reach **1 s**. The old sample clears as soon as the fitting changes. **Cancel** restores it. **Deploy + replay** measures the edited installation and follows the same crew order, even if a different Pod takes it.
3. Compare [the new orange copy](../art/pod-read-orange.webp). Both replies took 38.7 ms. The second came from a copy filled 489 ms earlier. Close the trace to check all 864 orders. A 5 s copy would also have fixed #864, while 12 other crews would still get blue.
4. Leave the renderer at 1 s and fit 30 s RAM on the API. Now 32 opens return blue. Open #852 uses API Pod 2’s own copy in 19.4 ms. Change the API to 1 s and follow #852 again. Its table read returns orange in 60.7 ms. An address ticket stays neutral until a machine supplies data.

On short screens, tap the mission title to see the save buttons. After closing a trace, the order number below the clock follows that crew again.

## Program one service

[Try Dark archive](http://localhost:5173/campaign?chapter=sky-prints&goal=5) · [Watch a deployment](../recordings/pod-template.mp4) · [Phone](../art/pod-template-phone.webp)

1. Start **Dark archive** directly with both clips off. Add **Standby +** and run the outage. B has orange fins, but the crews still miss 1,024 requests. Copying a row leaves the callers’ read routes unchanged.
2. Select an API host and open **API template**, or use **Pod template**. Drag B onto **Add reader**. Tapping the socket and then the table works too. Leave it on **If down B**. The marked 4 × 4 Node.js platform holds the program. The tables stay on the floor.
3. Switch to **Renderer**. An open uses the API’s reader. An uncached print uses the renderer’s reader. Fit RAM independently on either service for 1, 5 or 30 seconds. **Print RAM** on the floor changes only the renderer fitting.
4. **Deploy** and replay. This applies both templates to the next measurement, including future Pods. The small impressions preview the draft on occupied hosts. Each Pod starts with fresh memory. **Undo** restores the preceding installation.

| Callers allowed to use B during the outage | Correct and on time | Missed |
| --- | ---: | ---: |
| Neither | 1,244 | 1,024 |
| API only | 1,324 | 944 |
| Renderer only | 2,188 | 80 |
| Both | 2,268 | 0 |

Each run uses two API Pods with RAM off and three renderer Pods with a 1 s cache. The same equipment costs 13.77 of 15 credits over the 24 s workload. The fresh layout includes a reserved renderer on A so you can watch it restart. If you arrive from **The wrong fins**, you keep your own installation. See the [four-host run](#playtest) below. Earlier recordings of deployment and replication end the workload at 22 s.

A reachable reader can return a stale drawing or an empty result. Only unavailability activates the alternate. A player can choose B first and risk replication lag. The simulation makes no automatic repair based on the expected answer.

Try the same repair from **Renderer → Table A · Trace**. Follow print #2049 and fit B in the empty fallback socket. After deployment, the print uses a warm orange copy. The [80 remaining misses](../art/pod-route-remaining.webp) lead to open #2040 on API Pod 2. Fitting B there returns the drawing from B in 60.7 ms.

The current template has fixed sockets for table calls and a front cassette with independently fitted RAM and a read clip. A deployment starts a new measurement. Free placement inside the template and rolling updates remain open design questions.

## Watch a replacement warm up

[Watch the restart and both prints](../recordings/pod-restart.mp4) · [See the live copy in the template](../art/pod-live.webp)

1. Fit both fallback routes as above. Select **Inspect**, then the brass-pinned renderer on feed A at 16,7. Zoom in. If you carried a layout with all your renderers on B, place a reserved renderer on a connected A socket first. The numbers below use the fresh layout and seed 7143.
2. At 11.999 s, Pod 117 has orange fins. At 12 s, A loses power. The host boots at 18 s and the new Pod starts at 21 s. Tap **Next Pod** during the outage to jump to readiness. At 22 s the [empty socket](../art/pod-empty.webp) on Pod 1956 sits beside two renderers that kept their orange copies.
3. Choose **First sample**. Print #2055 makes six cable trips including a read from Table A. Watch the [slide rise](../art/pod-fetch.webp) and the [orange copy arrive](../art/pod-fill.webp). **End request** shows the crew received orange fins in 81.4 ms.
4. Close the trace. Choose **RAM hit** and **End request**. Print #2061 takes four trips and 38.7 ms. The same Pod serves a copy 17 ms old. Both crews receive the revision they asked for.

Pause at 22,082 ms. Two crews have reached the empty cache. Print #2055 fills it at 22,083.42 ms. The second read for #2058 is already under way and fills it again at 22,112.06 ms. A hit leaves the expiry time alone. On a busy floor **First sample** can already be a hit. RAM and outstanding reads include every call, even when the journey view samples only a few.

## Does a receipt mean both copies are safe?

In [Dark archive](http://localhost:5173/campaign?chapter=sky-prints&goal=5), add **Standby +**. Tap the orange fins in the brief. [Watch the split](../recordings/sky-receipt.mp4) at the primary. When the write commits, a mint receipt pulse heads back to Rae and an orange copy pulse follows the branch to B. Both leave at 6,052.70 ms.

1. Press **End request**. [Rae has her receipt](../art/sky-receipt.webp). The copy reached B at 6,056.70 ms, but the drawer is still writing. B would still read blue.
2. Press **End copy**. [B now holds orange](../art/sky-applied.webp). It applied the change 29.3 ms after the receipt. Rae’s request still took 60.7 ms.
3. Step back once and follow the two pulses inside the same sleeve. Closing the trace restores your time and camera position.

## Find the bottleneck

Tap a machine to see its feed and occupancy. **Trace host** follows a sampled crew that visited it. A stack marks waiting work. A red pin rises for a refusal and retracts over 100 ms. Tap the queue peak to jump to the busiest moment. **Trace miss** follows a failed request across the floor. After a refit, tap the same number to compare that dispatch. Dense floors draw a sample of trips. Every request counts.

Pause with a machine selected. **Trace refusal** finds the closest recorded refusal by that Pod during its current lifetime. The nearest sample can fall just after the peak. A crew that got through this machine and failed elsewhere is eligible for **Trace host** only. If the crew reached a table, the ticket opens the program that made that call. An API refusal before any lookup has no table call to edit.

On **The broadcast**, crew #1651 spends 140.2 ms waiting at the API. The renderer refuses the print even though it has a free slot. Just 0.5 ms remains for 15.4 ms of work. Try changing API capacity first and watch how much time the renderer gets.

**Fabric** connects panels. Select **Panel** on the trunk, then **Fiber** and tap the server and panel in either order. Repeat to unplug. A building beside a trunk stays offline until wired. Each panel accepts up to 11 building leads. The public panel reserves connections for the two drawing tables.

**Bank** builds two service rows, their panels and their individual fibers. Drag it out from a live branch. **+ A** and **+ B** extend an open row on the chosen power feed. Place API servers and renderers individually and wire them to a panel to change the ratio. Warm hosts arrive in one second. Reserved hosts can start during a shortage. Elastic hosts start on demand when rentals are available. Fitting every socket can waste money and churn the cache.

## Playtest

The following run used seed 7143 with both read clips off. The same layout carried through all seven goals at 1366 × 768 and 390 × 844, including the final reload. The grader checks save receipts, the fraction of correct replies within 160 ms and the bill. There is no required topology.

| Shift | Experience with the preceding design | One change and measured result |
| --- | --- | --- |
| Sky on file | The disconnected API cannot acknowledge the save. All 280 opens miss. | One cable restores the write and 280 reads. |
| Print shop | The direct route still serves 56 opens. All 210 print requests lack a renderer. | A renderer on feed B gets the service to 266/266. |
| One hot drawing | The first API peaks at 13 waiting. One pair returns 19/756. Two pairs without caching return 157 and the SQL queue peaks at 6. | Two pairs with 30 s private copies return 756/756. Eight opens/s still read the table. |
| The wrong fins | 400 prints show blue fins after the change. A 5 s cache leaves 12 wrong, enough to miss 99%. | At 1 s all 864 replies are correct. Compare [the stale result](../art/sky-1366-wrong.webp) with [the same request after the edit](../art/sky-1366-v2right.webp). |
| Dark archive | The second save goes through. Feed A fails at 12 s. The primary starts rebooting at 18 s. 1,016 requests miss. | Route both services to the read-only copy on B when A is down. Two pairs on B return 2,268/2,268 for 12.52 credits. |
| The broadcast | Sky is final. Rental capacity sells out until 10 s. [The first bank](../art/sky-1366-firstRack.webp) fills up. Even 68 servers and 68 renderers with 1 s copies miss 20,506. | Eleven reserved banks alongside the warm pairs and 30 s copies serve all 53,828 for 135.28 credits. |
| Every launch site | The last design returns 31.94%. Reserving every extra socket returns all but one request but costs 442.68 against a limit of 410. | [127 API servers, 127 renderers and two tables](../art/sky-1366-peak.webp) with five additional reserved banks and five elastic additions deliver 177,755/179,438 at 401.92 credits. Another mix with just 122 of each delivers 178,908 at the same cost. |

The last goal asks for up to 10,500 prints plus eight opens per second. The measured peak of 10,511 counts completions in a one-second window. The earlier five questions test connectivity, routing, cache pressure, freshness and data availability before capacity planning becomes the main problem.

## Replay checks

- At 6,052 ms the drawing table, owner receipt and standby still show the original. At 6,054 the primary holds orange. Rae has her second receipt by 6,061. The standby applies the change by 6,091.
- Print #434 hits old data in 38.73 ms with a 30 s cache. After shortening to 1 s, a table read returns orange in 80.06 ms. Print #864 takes 38.73 ms both times and changes colour. The [phone view](../art/sky-390-wrong.webp) distinguishes the part wanted from the part delivered.
- Replacing six cable steps with a 26-step detour preserved the entire trace of 1,124 flights. Each hop took 4 ms. The first save arrived back at 1,260.70 ms. Renaming and moving the goal left the frames and CPU history unchanged. Tightening just the acceptance threshold changed only the verdict.

[Campaign positions](../../../app/src/lib/pallet/works/shipyard-course.ts) declare direct-entry builds. [Workloads](../../../app/src/lib/shipyard/contracts.ts) map revision IDs to parts and declare traffic, incidents and promises. The [shared runtime](../../../app/src/lib/game/infrastructure/runtime.ts) chooses and serves the row. [Service measurements](../../../app/src/lib/game/infrastructure/service-line.ts) and [trip reconstruction](../../../app/src/lib/game/infrastructure/line-trip.ts) feed the replay. The read ticket never contains the requested answer as its payload.

The [image-service design exercise](https://www.designgurus.io/learn-system-design/designing-instagram) motivates separating uploads from read-heavy delivery. [Azure’s cache-aside guidance](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside) explains the private-copy consistency problem. [Kubernetes Services](https://kubernetes.io/docs/concepts/services-networking/service/) separate the route to a ready backend from the control plane. The game’s rates, durations, controller policy and prices are teaching parameters.
