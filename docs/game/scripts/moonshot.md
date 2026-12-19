# Moonshot

*Staff Campaign*

How much of the launch fleet should be running before anyone asks for a drawing? At Nova you decide what to rent, what to reserve and when Kubernetes should request more copies. A useful answer must explain both the first missing schematic and the bill after the crowd leaves.

[Play](http://localhost:5173/campaign?chapter=moonshot) · [Watch the yard grow](../recordings/moonshot.mp4) · [Compare outage designs](../scaling.md)

### The first download

The rocket works has its annual contract. Now the crews want Sky’s schematic at their benches. A crew opens the drawing, one ready Node.js Pod reads the published copy and the reply has 100 ms to reach the bench. A late drawing misses that assembly step. Every building has room for one Pod.

Two buildings get the shop through an ordinary shift. What happens when more shops open the drawing together? At 300 reads a second even two healthy copies will fall behind. Try asking for more copies on the same fleet. Compare how many Kubernetes wants with how many can actually answer. Now try the opposite. Does a ready machine help while its Pod is starting?

Try four warm hosts with the Pod base and maximum still at two. [Two machines sit vacant](../art/moonshot-vacant.webp). The bill doubles from 1.92 to 3.84 credits while 978 crews still miss their deadline. Put four Pods on those same four hosts and every crew gets a drawing. Select a machine to distinguish a booting host, a starting Pod and an empty place.

### Open the second line

A second production line joins before the first finishes. A warm host is ready at the start and costs 0.08 credits each second. An automatic rental costs the same while booting or running and can shut down after the rush. Both take a full second to start a new Pod. A cold host takes three seconds first.

The supplier offers another deal. Reserve a place for 0.05 credits each second of the run, including quiet time. This buys the right to start the machine even when other teams have taken the last rental. It still has to boot. Compare a warm building with a reservation on the same order. Which one can answer the very first crew? Can you get the second line running for less?

### Sold out

The supplier’s ordinary rentals sell out ahead of launch. Machines already running stay up. The opening crews have less time than a cold host needs. The next shift doubles their demand before rentals return. What did you pay for in advance and which copies can arrive in time?

Tap **Pending** to find a host that illustrates the wait. If several things are holding up placement, tap the pending count again for the next cause. Follow the times beside a host to step through its actual changes. When its Pod becomes ready, **First reply** goes to the first drawing a crew received from it. **Back** restores the instant you started from.

### A short broadcast

The flight director puts a link to Sky on a public broadcast. Most of the time only the shop is reading. Keep an eye on the bill during the lull. A reservation can cost more than a short rental even at a lower rate.

Base Pods stay requested. Each second Kubernetes checks the last second’s traffic and asks for a Pod per 66 reads, up to the maximum. A Pod here can serve about 88 reads per second. The spare room helps it absorb growth. The controller waits for four lower readings before it starts releasing extra copies. Watch the rehearsal and the broadcast. How much does the fleet grow while the crews are already waiting?

### The moon launch

The factory gets first access before the public link goes live. A supplier shortage coincides with the crew release. Then the workshops go quiet and the public rush hits a much larger site. A single second with thousands of replies won’t rescue a plan that loses the opening crews. Can the same installation absorb both rushes without paying for a full site all day?

Compare the number of on-time drawings, the best second and the bill. A capacity guarantee is useful at the moment a host is scarce. A running copy is useful at the moment a request arrives. The two moments can be several seconds apart.

### A dark launch pad

The public launch is going ahead despite repairs on power supply A. All the machines on that supply will go dark together. A second zone gives the fleet independent power. Count how many copies can answer while A is down. Are enough of those copies running before the cut? Watch how long the missing ones take to come back.

Moving a host to another zone protects it from the same cut. There is still one fleet bill, and each copy still needs a working host.

## Author notes

**Decision and boundaries.** Extend the two-host Launch control exercise and Fleet contract’s cost comparison. Keep one Kubernetes Deployment and one public service, with one small Node.js Pod per host. The player sets a warm floor, reserved places, total host cap, Pod floor, Pod cap and number of power zones. The shared infrastructure controller schedules and drains Pods, realises pending demand, starts and stops hosts and meters them. The shared request path admits work and delivers or misses each reply. The application binds the knobs to a plan and exposes time-stamped readings. This scenario supplies only equipment, demand, pricing, incidents and shipment thresholds. The object is the same published Sky schematic on every successful read. There are no edits, origin reads or per-person histories in this workload.

**Model assumptions and research.** [Hello Interview’s ticket launch problem](https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster) motivated the concentrated read traffic around a release. The [Kubernetes workload autoscaling guide](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/) describes adjusting replicas against measured demand. [Node autoscaling](https://kubernetes.io/docs/concepts/cluster-administration/node-autoscaling/) explains how pending Pods can prompt a separate decision to provision machines. [EC2 capacity reservations](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-capacity-reservations.html) and [billing unused capacity](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/capacity-reservations-pricing-billing.html) informed the availability guarantee and the idle charge. Nova’s lower reservation rate is a fictional negotiated price. Rates, whole-second samples, startup speed and scale-down policy belong to this simulation. Fleet contract’s coverage only discounts hours. Here a reservation actually protects access to a host.

The blue cable carries Sky requests and responses between the crews and the array. The green lead belongs to the Kubernetes controller. Its wheel turns as Pods start. At 25 seconds of the final release an already placed fleet can serve the entire wave without a new placement. Each animated trip samples a real dispatch and response. The counters include every request.

### Replaying the release

The six independent measurements share one board. Next goal carries the actual settings. Fresh links begin with one plausible prior design. Each row below is a player-visible choice, in order **Warm, Reserved, Limit, Base, Max, Zones**. Limit includes warm and reserved hosts. A reservation held during a power cut still costs money.

| Release | Offer in reads/s from the indicated second | Incident | Target within 100 ms | Best second | Budget |
| --- | --- | --- | ---: | ---: | ---: |
| First download | 2s 300, 10s stop, end 12s | None | 99% | 290 | 4 |
| Second line | 2s 300, 5s 600, 13s 120, 15s stop, end 16s | None | 99% | 590 | 9 |
| Sold out | 2s 600, 6s 1,200, 14s 180, 19s stop, end 20s | Ordinary starts blocked until 13s | 99% | 1,180 | 22 |
| Short broadcast | 2s 300, 6s 120, 23s 1,500, 29s 2,400, 36s 120, 37s stop, end 38s | None | 90% | 2,300 | 55 |
| Moon launch | 2s 600, 5s 1,200, 9s 120, 25s 2,800, 31s 4,600, 38s 120, 39s stop, end 40s | Ordinary starts blocked until 14s | 93% | 4,500 | 101 |
| Dark launch pad | Same as moon launch | Same shortage and power A out from 26s until 32s | 96.5% | 4,500 | 123 |

All counts below come from the measured release at seed 7143. Shortage and outage intervals include their start and exclude their end. Best second counts completions within a one-second window. It can exceed the new request rate when a queue clears.

| Release | Previous design, on time | Example settings | On time / sent | Best second | Credits |
| --- | ---: | --- | ---: | ---: | ---: |
| First download | 59.25% on 2,0,2,2,2,1 | 4,0,4,4,4,1 | 2,400 / 2,400 | 300 | 3.84 |
| Second line | 67.07% | 4,4,8,8,8,1 | 5,940 / 5,940 | 600 | 8.32 |
| Sold out | 66.05% | 8,8,16,16,16,1 | 12,900 / 12,900 | 1,200 | 20.80 |
| Short broadcast | 74.65% | 8,8,32,16,32,1 | 27,074 / 29,160 | 2,541 | 53.12 |
| Moon launch | 66.66% | 8,24,64,32,64,1 | 53,825 / 57,640 | 4,846 | 99.36 |
| Dark launch pad | 29.93% | 8,32,64,48,64,4 | 56,062 / 57,640 | 4,903 | 120.32 |

The two copies on opening day return 1,422 of 2,400 drawings. Four warm machines with two base copies and a maximum of four can clear 311 replies in a second, but 234 requests miss while the controller catches up. On the second line, eight warm machines deliver every reply but cost 10.24 credits. For the same number of copies, four warm hosts and four reservations do it for 8.32. At the supplier shortage, eight warm hosts without reservations miss 3,912 of 12,900. Four extra reservations cut that loss to 1,068. A crew arriving at 2s still needs a warm host.

During the broadcast, start from 8,8,32,16,32,1 and reduce Max to 24. At 90.92% and 48 credits the remaining miss is the short peak at 2,112/s. Opening both caps to 64 costs 56.32. The earlier limit leaves some money for a smaller contract. A different offer of 4,16,32,16,32,1 also qualifies at 51.68. During moon launch, lowering the warm floor from eight to four cuts the bill to 94.88 but loses the 93% promise at 92.57%. Keeping only eight reserved places works for 100.64 credits.

### Follow a missing drawing through a refit

Start [Sold out](http://localhost:5173/campaign?chapter=moonshot&goal=3) with eight warm hosts, four reservations, a limit of 16, Base and Max at 16, and one zone.

1. **Finish** and tap **See 6603.17 ms**. H9 refused read #3120. All twelve ready Pods are serving traffic. H9 is running on a reservation. The other four Pods are pending.
2. Tap **4 pending**. H13 is one of four sold-out rental slots. A pending Pod has no assigned host. H13 illustrates the missing capacity, while the original crew’s request stays on H9.
3. Follow H13 to 13 s, 16 s and 17 s. The rental becomes available, the host boots, then the Pod starts. Its first drawing reaches a crew at 17,019.36 ms. The surge ended at 14 s.
4. Tap **Back**. Raise only **Reserve** to eight and tap **Recheck #3120**. H9 now has capacity. That same read takes 4 ms to reach it, 11.36 ms on the CPU and 4 ms back. Finish to compare 11,832 of 12,900 for 19.04 credits with all 12,900 for 20.80.

Try Base and Max at 24 while keeping the host limit at 16. Eight Pods remain pending even when all crews get the correct drawing. In **A short broadcast**, try Max 24 with space for 32 hosts. At 2,400 requests/s the controller’s load target is 37. Max limits the request to 24 and all 24 can be ready with zero pending. The load target includes headroom. The customer promise still decides whether the design works.

### A view of the last six seconds of the outage

At 26s the previous single-supply contract loses every copy. Four zones alone recover 88.86%, with 4,846 replies in the best second. In the passing example, 48 copies are active before the cut. Losing twelve leaves 36 online and brings twelve replacement hosts into boot. The first second of the cut costs ten replies. At 31s the replacements make 48 active, still short of the 4,600/s crowd. Supply A returns at 32s. By 35s there are 64 hosts ready and only 48 active Pods. At 36s all 64 can answer. A fully warm 64-host design delivers the same 56,062 drawings but spends 197.12 credits. A second winning contract of 8,8,64,48,64,4 costs 119.36 for 56,061 returned in time.

### Verification

In Chromium, enter from Fleet contract’s last goal by buying nine hosts, pressing Finish and advancing. Played all six goals in order on 390 × 844 at 2.625×, then the alternate route on 1366 × 768 at 1.25× with reduced motion. Both retained their edited policy across goals and a reload before the final result. The second path reached the same service grade with fewer reservations. Also checked progression at 320 × 568 and outage playback at 812 × 375. Short screens require scrolling to reach all controls.

A tap on Warm and the fourth host sets four warm machines. Try Undo and increase Limit by one step instead. A blank, connected site has no rent until it boots. On the last goal, See at 26 s shows the first failed request with all four banks on supply A. Pause and resume Watch cut on the four-zone solution. The second from 36 to 37 returns 4,903 drawings as the queue clears. The following second returns all 4,600 new requests.

Replaying the final release with a different title, pad and menu names, at the start of another sequence, preserved all host frames and results. Repeats at seeds 7143 and 8974 matched. Raising the service target alone to 99% changed the verdict with identical timing, throughput and rent. The 56,062 successes and 1,578 misses account for all 57,640 requests.

At Watch cut’s 37 s stop, H64 reports its 79 replies during 36–37 s alongside the fleet’s 4,903. A host that just lost power, rebooted or changed Pod state shows that transition first. On phone and reduced-motion desktop, the 8- and 32-reservation plans still returned 56,061 and 56,062 drawings respectively. An isolated weather-read workload confirmed the boundary on both displays. H1 showed 50 replies at 4 s, power loss at 5 s, boot at 7 s and a newly ready Pod at 11 s. Rewinding to 4.5 s showed only the 25 replies already returned in that interval.
