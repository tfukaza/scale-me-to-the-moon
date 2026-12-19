# Mission relay

Visitors need the current Sky blueprint at two launch docks. Each entrance returns a copy. The crew keeps the DNS answer for its advertised lifetime. A cached answer can outlive an entrance.

- A fiber cut closes West’s public entrance while its Pod stays up. Then East loses public access. Follow a lookup to a closed entrance. How soon will the customer ask for a fresh address?
- Now one healthy entrance has to answer 150 reads per second. Fit Pods on the actual buildings. West loses the whole region for five seconds. Check the first customer refused at the surviving entrance.
- Flight control wants an edition stamp on every blueprint. The edition service runs in East. Each entrance can call it independently. A local call needs a cable from East to Editions. A call from West also needs a private crossing. Follow one ticket out and back. A 200 ms promise covers both directions and all service time.
- The last revision draws 200 readers per second. Keep 90% timely with 11 credits. A WAN circuit has a fixed cost. Every call and return adds traffic. Compare money spent near the callers with money spent near the shared service.
- The launch broadcast brings 230 readers per second for ten seconds. East loses its public fiber during the rush. Can West still get a stamp for every copy? After the rush, West goes dark. Flight control raises the budget to 20 credits and needs 99% of all stamped copies back within 200 ms.

The application wires each caller to its own dependency. DNS, service admission, public and private outages and replica counts come from the shared infrastructure simulation. Only requests that actually visited the required service and returned on time count.

## Follow a cached address

[Play An old address](http://localhost:5173/campaign?chapter=mission-relay&goal=1) · [Watch the replay](../recordings/mission-entrances.mp4) · [Building review](../art-service-review.md#the-crew-address-clock)

**Will the next read ask DNS?** Run the starter to the end and select **See 5014.29 ms**. Try to predict which machine moves next. The broken public cable is red, West still has a blue Pod and the clock at the crew dock has 3.43 seconds left. The clock belongs to the readers. The TTL control on the dish sets how long a fresh answer can stay there.

| Stop | What group 32 sees |
| --- | --- |
| Issued · 2,442.86 ms | The dish moves. The clock shows W and starts at six seconds. |
| Next read · 3,300 and 4,157.14 ms | Reuse West. A lookup would be unnecessary. |
| Next read · 5,014.29 ms | [The public cable has failed](../art/relay-shut.webp). The group still holds West. No request reaches a Pod. |
| Next read · 5,871.43, 6,728.57 and 7,585.71 ms | Three more reads find the same closed route. The remaining time keeps falling. |
| Next DNS · 8,442.86 ms | The next read needs a fresh answer. East is available. The lift is still empty. |
| Result · 8,462.22 ms | [A copy of Sky arrives](../art/relay-lift.webp) with cone and nozzle. That read took 19.36 ms. The preceding four misses still count. |

Try a three-second TTL. At 5,510 ms the shutter has closed. The group last received West at 2,442.86 ms, so the address expired at 5,442.86 ms. Only its next read at 5,871.43 ms asks again. These are independent reads. Expiry never schedules a retry.

The service rotates through 60 groups of callers. Select **Watch group 32** on the crew dock to see the sequence, or use **Watch** from the blocked read. The dish, traveling lights, loss tally and lift follow that group alone. The racks, waiting trays and broken cables still show the shared installation. The replay lets the lift finish rising after delivery. The ticket reports the original latency. DNS takes no simulated time or credits here. At zero TTL every read asks for a new address, but a cable can still fail during a trip.

| TTL | Fresh lookups | Timely Sky copies out of 1,050 |
| ---: | ---: | ---: |
| 6 s | 180 | 874 |
| 3 s | 300 | 959 |
| 1 s | 540 | 1,008 |
| 0 s | 1,050 | 1,049 |

In the next shift the failure moves to [East’s waiting trays](../art/relay-refusal.webp). The surviving entrance received the read and could not start it in time. What would another address lookup accomplish now?


## Replay the same demand after an edit

Keep the six-second run as your first measurement. Lower TTL to zero, finish and select **Watch group 32**. The read at 5,014.29 ms now goes straight to East. Compare the new answer to the old one before changing any hardware. Replay pairs the service, group and scheduled read time. A changed destination or delivery number can be the result of the repair.

Carry zero TTL forward. At 5,264 ms group 10 reaches a live entrance. Its Pod refuses the read. Fit a second East Pod and finish again. **Watch group 10** follows the same demand through the enlarged rack. The copy arrives at 5,279.36 ms. Of 2,550 reads, 2,436 now arrive on time. Two Pods on each side reach 2,547.

The third promise requires a stamp. Without a cable the first read [returns without visiting Editions](../art/relay-skipped.webp). The 120 ms circuit takes longer than the whole 200 ms allowance on a round trip. With both routes, the 40 ms circuit and two Pods at each service, 3,956 of 4,050 copies arrive in time.

Carry that design into the fourth shift. Group 51 reaches Editions at 2,910.36 ms with 139.64 ms left and gets refused. Among 5,400 reads, 1,436 arrive on time. Compare two West Pods, three East Pods and three Editions Pods with buying every slot. Both deliver 5,276 copies on time. Only the first fits the 11-credit cap. With a one-second TTL the [first refusal at Editions](../art/relay-editions.webp) moves to group 47. The same two, three and three Pod counts pass at 95.85% for 10.68 credits.

## Two refusals at one press

[Play the fourth shift](http://localhost:5173/campaign?chapter=mission-relay&goal=4) · [Watch the experiment](../recordings/relay-press.mp4)

1. Start with zero TTL, weighted routing, the 40 ms circuit and two Pods at each service. Select **Finish**, then **See 2910.36 ms** and **Watch**. Group 51 got across the WAN. Which rack holds the Pod that refused its stamp?
2. Drag a plum die on East one step right. The [preview](../art/relay-replicas.webp) should show three Editions Pods while East still has two blue readers. Release and replay the same read. It waits about 15 ms at Editions and returns via West in 136.18 ms.
3. Finish again. Open the [next refusal](../art/relay-queue.webp). Tap **Waited 166 ms** on East to return to 6,224 ms. The wait ends at 6,390.36 ms. By the time Editions sees the request just 14.27 ms remain. Why did the third die fail to save this read?
4. Select **Result**. Drag a blue reader on East one step right. Group 5 gets a copy at 6,258.73 ms. **Undo** takes that read back to its refusal at 6,405.73 ms. Restore the reader and finish. Try spending the next credit at West and check both promises.

The physical blades, arrow keys and larger − and + controls adjust the same replica count. During cabling the whole rack is a single endpoint.

## The launch broadcast

[Play the fifth shift](http://localhost:5173/campaign?chapter=mission-relay&goal=5)

The broadcast opens with 150 requests per second. At 8 s that jumps to 230. At 9 s a crew asks for Sky. East has lost its public fiber, so a fresh address sends the crew to West. The stamp still lives in East. Watch the same crew after changing just one thing. How long does it take to reach Editions?

More readers can start more calls in West. A wider circuit can send more calls each second. Two circuits take 40 ms each way once a message is on the wire. Compare how long the message waits to leave. Both calls and replies incur a charge, even when the crew eventually gives up.

East’s public fiber returns at 15 s. The rate falls to 150/s at 18 s. West loses power from 20 to 26 s. Which seats can you afford to give up if everyone must use East again? Keep 99% of all 4,850 reads on time for 20 credits.

### What the replay knows

[RegionalIntake](../../../app/src/lib/pallet/works/regional-intake.ts) records the service, physical host, Pod slot, queue interval and CPU reservation at admission. A Pod can move on the rack. Its current seat controls the drawing and hit target. Its slot identifies the work. [ServiceContacts](../../../app/src/lib/pallet/works/service-contacts.ts) clips interrupted reservations at eviction. A refusal consumes no CPU. The remaining time comes from the original caller’s deadline.

Scheduling, grading, public and private transit and rent still come from the shared infrastructure run. Across 34 builds and two seeds the outcomes, timings and charges matched the earlier run. Renaming the boards, reversing goal order and changing the target preserved the work. A book and stock service also exercised slot reuse and Pod loss before the caller could hear back.

### Broadcast design notes

The player trades Pod placement against private circuit capacity. The application still routes both entrances to the same stamp service. The scenario changes only the read schedule, outages and targets, and offers another circuit throughout the installation. The shared regional network reserves one lane per direction. The 200/s and 400/s options take 5 ms and 2.5 ms respectively to put a message on a lane. A request that arrives during another reservation waits its turn. The game charges one credit for the circuit and 2 or 2.5 credits per thousand crossings. These are fictional rates for equal-sized messages.

The interview question is whether a healthy site can absorb a failed site's traffic. The [Google SRE workbook](https://sre.google/workbook/managing-load/) discusses spare capacity for failover. [Addressing cascading failures](https://sre.google/sre-book/addressing-cascading-failures/) explains how redirecting load can overload a dependency. The puzzle holds propagation delay fixed so the player can isolate the cost of waiting for a shared link.

### Broadcast playtest

Both entrances called Editions. These attempts used weighted DNS, three Editions Pods, a 40 ms private link and zero TTL unless indicated.

| West / East readers | Lane each way | Copies back within 200 ms | Credits | Observation |
| --- | ---: | ---: | ---: | --- |
| 2 / 3 | 200/s | 3,477 of 4,850 | 13.95 | Previous winner. Group 43 waited 173.12 ms for West. |
| 2 / 3 | 400/s | 3,485 | 15.60 | A wider link still waits for West. |
| 3 / 3 | 200/s | 3,350 | 15.15 | Group 41 spent 155 ms sending to the WAN. |
| 3 / 3 | 400/s | 4,836 | 20.38 | The same group got its copy in 115.73 ms. The lease failed. |
| 3 / 2 | 400/s | 4,836 | 19.58 | Two readers covered the smaller wave during West’s outage. |
| 3 / 2 | 400/s | 4,804 | 19.72 | One-second TTL also passed at 99.05%. |

Under the previous design 1,013 missed reads spent over half their allowance in the West queue. After adding a West Pod, 1,422 missed reads spent over half the allowance sending to the WAN. The replay highlights a sampled read when one step dominates a majority of misses. The measurement stays with its original order. A cut at 9 s still interrupts its own reads. It cannot explain most of the missed copies.

On desktop and phone the first four goals passed in sequence at 99.90%, 99.88%, 97.68% and 97.70%. The fifth inherited both calls, the circuit and the Pod counts. Select **See 10208.7 ms** on the carried design, then add a West reader and finish. **See 10200 ms** opens group 41. Watch, pause on the outward leg and resume. Tap the link reading and compare the two 40 ms circuits. Undo restored the higher lease after removing one East reader. Reload retained the passing one-second installation.

A sweep covered 432 combinations of TTL, routing, Pod counts and 40 ms circuits with both callers connected. The two passing cases above met both promises. Replaying six illustrative designs with seeds 7143 and 19 after changing the story and targets preserved the measured work. Complete receipts for 13 builds on each earlier goal with both seeds matched their pre-change digests, including the address traces.
