# What the player can learn from a failed launch

**Scale Me to the Moon · v0.3 Campaign · 16 December 2026**

We played 28 goals in 12 chapters. The best puzzles gave us a reason to change our minds. Widening a worker saved one urgent launch, then left eight workers waiting when ten crews called at once. The weakest moments came when the winning move changed something we couldn't see on the platform.

**Keep the current targets for the next playtest.** First make the deciding promise visible and give the player something specific to inspect when they miss it. Then try an optional second outage in Senior. We tested that change in the simulator.

| Priority | Where the player gets stuck | Smallest useful change | What to listen for in a human playtest |
| --- | --- | --- | --- |
| 1 | All eight builds in The depot opens save 20 cones. Only four meet the deadline. The visible goal counts cones. | Show “Save 20 cones in 200 ms.” On the next goal, draw the extra filing step beside the vault. | Can they explain why the same index helps later? |
| 2 | A zone goes dark changes from 30.67% to 97.21% with one power edit that leaves H2 looking the same. | Give each host a lettered power tap. Let the player move H2’s connector between A and B. Leave the data cables in place. | Before pressing Run, can they point to the surviving worker? |
| 3 | A passing 176 ms trip looks like 1,176 ms. A deleted upload says “Stored.” The second receipt puzzle celebrates the previous incident. | Show elapsed trip time first, label the tray “After cleanup” and open the recovered order. | Can they reconcile the grade with the order in front of them? |
| 4 | A player can pass a regional failure by preparing for just the named side. | After the first win, offer “Try the other outage” with the current build. Preserve the win. | Can they predict which surviving entrance will overload? |

**How to read the numbers.** The [coverage table](coverage.csv) counts 11,346 combinations of exposed settings, including inactive options. Seventeen goals have a win one setting away from the direct-entry starter. Across eight of 16 transitions, every previous win fails the next goal. Those counts describe the puzzles, not human success rates. Adding and wiring a building can take several gestures for one meaningful decision. Carryover can also put the player in a different position from direct entry.

## Kubernetes and worker capacity

### [One urgent launch](http://localhost:5173/campaign?chapter=shared-machine&goal=1) → [Ten launches](http://localhost:5173/campaign?chapter=shared-machine&goal=2)

**Keep this pair together.** One five-part package arrives at 1 s. One one-unit Pod finishes at 11,004 ms. Requesting ten of those Pods still takes 11,004 ms. Four units per Pod finish at 6,004 ms, just inside 6,100 ms. The game allows the win with eight pending Pods because there is only one job.

Carry that build into the second goal. The same ten slots now have to serve ten independent packages. These screenshots are both paused at 5.1 s. Compare the cartons at RabbitMQ and the occupied seats on H1.

| Four units per Pod | One unit per Pod |
| --- | --- |
| [![Eight cartons still on the RabbitMQ rack and two workers on H1](k-wide.webp)](k-wide.webp) | [![RabbitMQ rack cleared and ten workers on H1](k-narrow.webp)](k-narrow.webp) |
| Two Pods fit, eight wait. Four packages finish by 12 s. | Ten Pods fit. All ten finish by 12 s. |

The intermediate two-unit design finishes five. Only one of 25 settings combinations passes goal two. It is a fair constraint because the failed rack says how many slots and Pods it holds. Make the worker footprint tangible by dragging a clamp across adjacent seats on the template, then stamping copies. Keep the host's ten slots fixed here. Buying a bigger platform would bypass the intended lesson. [Board rules](../../../../app/src/lib/pallet/works/junior-fleet.ts#L15)

### [A host goes dark](http://localhost:5173/campaign?chapter=keep-three&goal=1) → [A zone goes dark](http://localhost:5173/campaign?chapter=keep-three&goal=2)

H1 fails at 6 s. At 170 reads/s, one Pod serves 48.46% on time. Two packed Pods reach 92.22%, below 95%. Spreading two across hosts reaches 96.92%. Every configuration costs 2.64 credits. Four Pods can pass without learning placement, so offer a two-Pod comparison before adding capacity. Show the surviving Pod working during the replacement’s one-second startup.

In the second goal, 160 reads/s meet a shared power failure. Here is H2 at 4 s, two seconds before the cut. We could see the worker and its cable. We couldn't tell which supply fed the host.

| H2 sharing A | H2 using B |
| --- | --- |
| ![H2 and its resident Pod on A](k-gridA.webp) | ![H2 and its resident Pod on B](k-gridB.webp) |
| 30.67% on time | 97.21% on time |

The [failed floor at 6.8 s](k-zone.webp) shows both dark hosts and two pending Pods. Label each socket with a stamped A or B and let every tap on the failed supply go dark together. In a separate simulator run, moving only the first goal's failure from H1 to H2 took the packed pair from 92.22% to 100%. The split pair held at 96.92% either way. [Placement controls](../../../../app/src/lib/pallet/works/fleet-cluster.ts#L50)

### [Launch window](http://localhost:5173/campaign?chapter=opening-night&goal=1) → [A surprise launch](http://localhost:5173/campaign?chapter=opening-night&goal=2)

**Make the cost of starting too late visible.** One slot is always available. Renting H2 adds three. In the first goal the crew jumps from 40 to 320 reads/s at 8 s. The player needs 99% within 200 ms for at most 3.7 credits. Each row changes one choice from the previous row.

| Base Pods | Scaling | H2 | On time | Credits |
| ---: | --- | --- | ---: | ---: |
| 1 | Fixed | On demand | 36.95% | 0.70 |
| 1 | Follow load | On demand | 60.79% | 3.34 |
| 1 | Follow load | Warm | 84.62% | 5.50 |
| 4 | Follow load | Warm | 100% | 5.50 |
| 4 | Follow load | Timer 4–16 s | 99.90% | 3.58 |
| 4 | Fixed | Timer 4–16 s | 99.90% | 3.58 |

The [10.2 s frame](k-react.webp) shows four pending requests for Pods and an empty H2. A three-second host boot and a one-second Pod start explain the gap. The timer lives in a different window from the Pod controls. Put two movable stops on the platform's launch clock. Show H2 powering up for three ticks, then each reserved seat closing for one. The ten passing combinations all request four base Pods and the same lease. Five limits and two scaling modes lead to the same winning result. A success message should credit the lead time.

The early surge now runs from 5–21 s. The target falls to 76% within 200 ms for at most 6 credits. The carried timer returns H2 at 16 s and serves 65.70%. Moving its end to 22 s yields 87.24% for 5.08 credits. Renting continuously gives 100% for 7, over budget. One base Pod with Follow load and on-demand rental passes at 78.54% for 5.56 credits.

**Optional replay tested in simulation.** Shift the same 16-second surge within a 26-second run. Keep 5,330 requests, the 200 ms deadline and the 6-credit limit. Only the middle column is shipped. Each cell shows on-time service and credits.

| Build | Rush at 3 s | Rush at 5 s | Rush at 8 s |
| --- | --- | --- | --- |
| Four fixed Pods, rent 4–22 s | 78.54% / 5.08 | 87.24% / 5.08 | 91.52% / 5.08 |
| Four fixed Pods, rent 6–22 s | **69.83%** / 4.60 | 78.54% / 4.60 | 83.10% / 4.60 |
| One base Pod, Follow load, on demand | 78.54% / **6.04** | 78.54% / 5.56 | 78.52% / 4.84 |

The early launch leaves one build short on deliveries and another four hundredths over budget. Let players try both dates after winning. Announce the time before asking them to commit. [Rental and autoscaling rules](../../../../app/src/lib/pallet/works/fleet-cluster.ts#L81)

### [Two entrances](http://localhost:5173/campaign?chapter=second-region&goal=1) → [An entire region](http://localhost:5173/campaign?chapter=second-region&goal=2) → [Fetch the edition](http://localhost:5173/campaign?chapter=second-region&goal=3)

The [snapped West fiber at 6 s](k-fiber.webp) is worth preserving. The gap is obvious while the endpoint remains powered. At 70 reads/s, changing the address lifetime from 6 s to 1 s to 0 s gives 81.81%, 96% and 99.90% within the deadline. A short-lived address wins here. This workload has no graded penalty for extra lookups. The [December 17 replay](../../scripts/mission-relay.md#follow-a-cached-address) now shows group 32 reusing West. The corrected six-second starter gives 83.24%.

The next goal raises the rate to 150 reads/s and requires 94% on time for at most 4 credits. One Pod per side gets 67.61%. Give East another Pod and it passes at 95.53%. The second column below changes only the region that loses power at 10–15 s. Both public fiber incidents stay fixed.

| West / East Pods | West outage in game | East outage in simulation | Lease |
| --- | ---: | ---: | ---: |
| 1 / 2 | 95.53% | 74.31% | 2.10 |
| 2 / 2 | 99.88% | 99.96% | 2.80 |

**Try the other outage** has room for alternatives. Twenty-four of the 35 settings combinations that pass the original also pass the reverse. Keep the cheaper asymmetric win for the original promise. Let players defend their choice after seeing the other failure.

Finally, both entrances must fetch the East edition. On the two-plus-two build, skipping the call gives 0%. With two edition Pods the disconnected WAN and the 120 ms link both give 81.48%. One has zero crossings. The other spends 1,338 crossings on calls with a 240 ms round trip before processing. At 40 ms each way, 1,343 crossings produce 97.68% on time for 8.49 credits. Keep the different failure messages. Let a player follow one returning packet past its deadline. [Regional workloads](../../../../app/src/lib/pallet/works/advanced-fleet-cluster.ts#L472)

## Turning database work into visible consequences

### [The depot opens](http://localhost:5173/campaign?chapter=blog-data&goal=1) → [Rush at the depot](http://localhost:5173/campaign?chapter=blog-data&goal=2)

The compact goal reads “Cones saved ≥ 20.” All eight combinations do that. With the tank index, the last save lands at 320 ms. Embedding the tank too takes 380 ms. Drop the index and the embedded build wins at exactly 200 ms. A tag without the index takes 140 ms.

Now 32 orders arrive 16 ms apart across 73 models. Both unindexed examples manage 2/32 on time. Restoring the index on the embedded design gives 10/32. A receipt points out a redundant 24 ms master lookup. Skipping it gives 32/32. Keep the reversal. Put the deadline on the order and show a second filing stroke at PostgreSQL so the player can see where the time went. [Record workloads](../../../../app/src/lib/pallet/works/kit-records.ts)

### [Launch tickets](http://localhost:5173/campaign?chapter=short-links&goal=1) → [Check before printing](http://localhost:5173/campaign?chapter=short-links&goal=2)

Three codes arrive 120 ms apart. Key-only saves take 35 ms but produce no family listings. Waiting for both takes 80 ms, past 60 ms. Returning after the key and finishing the list by closing wins. Code 800 has its capsule at 35 ms and its fins at 80 ms.

The next printer checks both at confirmation. The same build gets all three working keys and zero complete listings at save. Waiting for both now wins under 100 ms. Both goals advertise “Working codes ≥ 3.” Put the printer's two-part die at the point it actually checks, first at closing and then beside the departing receipt. [Receipt gates](../../../../app/src/lib/pallet/works/kit-records.ts#L135)

### [Two stamps](http://localhost:5173/campaign?chapter=unexpected-query&goal=1) → [The repeated order](http://localhost:5173/campaign?chapter=unexpected-query&goal=2)

**The best database lesson was behind the magnifier.** From a failed run, open Enlarge packet → Fetched parts. The correct cone keeps returning with the wrong nozzle. A player can see why PostgreSQL spent 233 ms retrieving 100 candidates to keep ten.

[![Three correct cones paired with three incorrect nozzles, with 90 of 100 fetched models discarded](data-discarded.webp)](data-discarded.webp)

Reading both individual indexes pulls only ten full models in 78 ms. The paired index is faster at 31 ms but needs a third shelf. Then eight orders arrive 24 ms apart and the extra shelf becomes available. Two singles deliver only 3/8 on time. A 138 ms wait puts a 78 ms job at 216 ms. Adding the pair delivers 8/8. Let the first rejected nozzle fall down a return chute beside the vault. Selecting it should open this exact view. [Query mechanics](../../../../app/src/lib/pallet/works/kit-records.ts#L224)

### [One printed ticket](http://localhost:5173/campaign?chapter=edge-cdn&goal=1) → [A replacement nozzle](http://localhost:5173/campaign?chapter=edge-cdn&goal=2) → [The museum order](http://localhost:5173/campaign?chapter=edge-cdn&goal=3)

Placing the CDN alone leaves six origin reads. Connecting its fiber drops that to one for six scans. Keep the “Unwired” cue. The next update replaces fins with a nozzle. The connected shelf returns the previous drawing twice, giving 3/5 correct operations. Purge brings that to 5/5.

The museum then wants fins, nozzle, fins. Purging the shared URL still gets only 1/3 scans right. The original has been overwritten. A 63 ms reply is fast and wrong. Per-edition URLs serve all three in 63, 63 and 22 ms with two origin reads. Bypassing the shelf also gets the scans right but spends three reads. Show two punched tickets with different revision marks beside the crane. Count the save separately from the three scans so the target of four makes sense. [Edition rules](../../../../app/src/lib/pallet/works/kit-path.ts#L527)

## Workers, retries and delivery

### [Six seconds to curtain](http://localhost:5173/campaign?chapter=premiere&goal=1) → [The uplink goes dark](http://localhost:5173/campaign?chapter=premiere&goal=2)

Eight launch films need previews by 6 s and HD packages by 40 s. One FIFO worker delivers 2/8 previews and all eight HD files. Preview priority gives 6/8. Preview 7 spends 6 s waiting before its 1 s render. Two slots for $16/hr win, either together or split.

The split build carries into a public fiber failure. It encodes both required films but publishes neither. Connect A to S3 and one arrives. Connect B too and both arrive. Two slots on A can also win with one uplink. Keep the two viable layouts. Give each local reel a matching empty spindle on S3. Right now a preview reads as a nose cone and an HD file as four unrelated missing parts. Let the player recognize four frames of the same flight at both ends. [Film jobs](../../../../app/src/lib/pallet/works/line-cards.ts#L234)

### [Did my entry arrive?](http://localhost:5173/campaign?chapter=upload-intake&goal=1) → [Four judges](http://localhost:5173/campaign?chapter=upload-intake&goal=2) → [An interrupted video](http://localhost:5173/campaign?chapter=upload-intake&goal=3)

All four previews finish. Issuing IDs at first byte or after completion still gives zero valid IDs within 500 ms of the last byte. Ada has no queued work in the first case. The second response takes 1,044 ms. Issuing on enqueue gives four valid IDs. The first trace separates saved at 268 ms, ID at 280 ms and ready at 1,280 ms.

Four judges then poll each of eight jobs. Keep SQL reporting on and poll steadily. Each column counts jobs out of eight.

| Poll every | Valid ID in 500 ms | Ready by 8 s | Seen within 600 ms of completion |
| ---: | ---: | ---: | ---: |
| 100 ms | 3 | 6 | 4 |
| 250 ms | 6 | 7 | 6 |
| 500 ms | 8 | 8 | 8 |
| 1 s | 8 | 8 | 3 |

**Keep the middle optimum.** Let four judge lamps flash at the artist's desk each time they ask. A finished reel can sit beside a dark lamp until someone checks. That shows both kinds of failure without a new window.

Finally one upload drops after 6 MiB. Writing chunks cuts peak RAM from 34 to 8 MiB but leaves 6 MiB behind. Delete clears it. The banner confirms deletion. The [enlarged empty tray](k-cleanup.webp) still says “Stored” at 774.5 ms. Pair “Before cleanup” with “After cleanup” on the tray. [Stage assignment](../../../../app/src/lib/pallet/works/line-upload.ts#L285)

### [Missing receipt](http://localhost:5173/campaign?chapter=receipts&goal=1) → [Shard outage](http://localhost:5173/campaign?chapter=receipts&goal=2)

Six valid solar returns and a stray tank reach the workers. A crash before saving order 1 and a lost acknowledgement on order 2 create two distinct failures. Acknowledging at handoff settles 5/6 once. Waiting for commit still settles 5/6 once, but now order 2 pays twice, going from 10 to 20 points. Deduplicating by buyer suppresses legitimate work and gets 4/6. Using the order number pays all six once. Keep the double solar array visible on the ledger. Explain up front that the crew earns ten points per returned array.

Order 3’s shard goes dark until 6 s. Two attempts with a two-second gap quarantine the order at 5 s. A four-second gap saves it at 7 s. Three attempts with two-second gaps also win, at 8 s. In the winning replay the highlighted receipt is still order 2's duplicate. Focus the repaired third order, with two or three punch marks on one ticket. [Ledger evidence](../../../../app/src/lib/pallet/works/line-effects.ts#L355)

### [Two counters](http://localhost:5173/campaign?chapter=night&goal=1) → [Two worker badges](http://localhost:5173/campaign?chapter=night&goal=2) → [Address rush](http://localhost:5173/campaign?chapter=night&goal=3)

The second counter and its cable alone leave 4/8 correct. Routing nozzles to B gives 8/8. In goal two, the working route scores only 5/11 permission checks. Restricting the stock report to its assigned worker raises that to 6. Requiring the same owner on edits gives 11. The winning “Refused” is valuable. Stamp the actor and owner beside the refused edit so players know which refusal protected Ada.

Now 41 redirects jump ahead of two cones every second for ten waves. Keep the earlier routing and permission rules. Unlimited delivers 90 timely redirects but zero timely cones. The first highlighted cone spends 820 of 856 ms in line. Limits of 2, 4 and 6 per second give 20, 40 and 60 timely redirects, respectively, and 20 timely cones each. Both 4 and 6 pass. Show the rejected envelopes beside NGINX. At 6, 35 are refused per wave. The winning banner says “Delivery · 1176 ms” against a 200 ms deadline. The inspector reports a 176 ms trip. Use “176 ms trip · arrived at 1,176 ms.” [Delivery label](../../../../app/src/lib/pallet/works/PalletWorks.svelte#L1624) · [Workload](../../../../app/src/lib/pallet/works/kit-stamps.ts#L243)

## Reproduce the pass

Four agents used separate Chromium saves on the local working tree on 16 December 2026. We entered through Play campaign → Chapters, played the 28 linked goals, changed builds, inspected failed work and checked carried designs. We sampled Run, Pause, Finish, seeking, undo and reload. At 390 × 844 the shared-machine build and completion marks survived reload, and Enter and Undo changed and restored the Pod count. The data reviewer also resumed the winning query on a phone-sized viewport. We used isolated browser profiles while the game was under active development. One live development refresh reset playback. We repeated that run.

To spot-check a goal, compare the starter with its first winning build in a fresh browser profile. The [saved table](coverage.csv) records control order and zero-based option indices separated by dots. Min changes counts settings that differ from the starter, irrespective of the number of clicks. Prior wins still passing counts exact unchanged combinations across successive goals.

We used [Campaign shifts](../../../../app/src/lib/pallet/works/course.ts) with [seed 7143](../../../../app/src/lib/pallet/works/catalog.ts#L35), the full authored schedule from time zero, and no extra warmup. The study checked the starter and first winning setting on each goal against [Playback](../../../../app/src/lib/pallet/works/playback.ts#L554). Direct measurement covers settings combinations. Free placement geometry, every possible input sequence, every device and old save formats are outside that count. Existing chapter names and grading belong to the working tree. Only the explicitly described timing and outage comparisons use modified copies of demand. The game and its saved progress were left alone.

The observations establish what the game shows and rewards. They cannot establish whether a new player enjoyed it or retained the lesson. For a human session, pause before the second workload, ask the player to point to the first thing that will fail, then let them change one thing. Record their prediction, first edit and explanation after the replay. A player who wins by increasing every setting and cannot explain the order's fate is the most useful person to listen to next.

### Timing check during development

The last targeted run during this review passed 451 of 452 tests. The queue test expected the worker to start when the package left RabbitMQ. The in-progress [trace change](../../../../app/src/lib/pallet/works/fleet-cluster.ts#L561) recorded departure at 1,000 ms and arrival at 1,004 ms in Ten launches. Across both shared-machine goals, all settings and seeds 7143 and 4919, 334 dispatches each had a worker slot and exactly 4 ms in transit. The other 216 orders stayed queued until the run ended. The fleet suite passed all 25 tests on an isolated copy of commit `ece745b`. The game agent received the mismatch. Recheck the two timestamps separately when the timing change lands. The screenshots above predate that in-progress control and timing work.
