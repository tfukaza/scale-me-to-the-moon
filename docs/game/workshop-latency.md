# When a free slot is too small

In [The export queue](http://localhost:5173/campaign?chapter=overnight-farm&goal=2), the host sometimes has a free slot and a Node.js Pod still cannot start. Look for a steel clamp across a blue fan and a bronze reel. The logger travels with that Pod. They need two slots on the same host. The independent logger has two reels and occupies one slot of its own.

[Watch the Kubernetes rack at 1×](recordings/kubernetes-placement.mp4). Compare two attached loggers in the first four seconds with one shared logger in the next six. Watch the violet export worker leave. The last two clips contrast a red failed readiness probe with a serving replacement. The fan, vent and recessed startup hardware borrow their silhouettes from v0.2.

## What fits on the host?

Keep the owned GPU, pool access and three parallel master workers. Start an export worker every five seconds. All ten packages and at least 3,350 logged replies must arrive. The on-time target is 99%.

| App slots | Logging | Observed result |
| ---: | --- | --- |
| 5 | Sidecar | Two app Pods fit with their loggers. Only 88.94% of requests are on time. One more free slot cannot accept the third pair. |
| 4 | DaemonSet | Requests reach 100%, but only 7/10 packages and 2,803 logs arrive. The exporter and logger compete for the fourth slot. |
| 5 | DaemonSet | Three app Pods, one exporter and one logger fit. 100% on time, 10/10 packages and 3,400 logs at 7.7 credits. |
| 7 | Sidecar | Three app Pods with their own loggers fit beside the exporter. Same service at 9.1 credits. |

Follow the worker from 1,004 to 3,004 simulated ms. Its slot opens at completion. A new worker starts at 5,000 ms and becomes ready at 6,000 ms. The independent logger can move on the drawing when the rack compacts. Its Pod identity stays the same. The scheduler decides placement and readiness. The picture follows those decisions.

## Other cluster trials

Replayed the [eight Junior goals](workshop-playtest-hosts.md#how-much-work-fits-on-one-host) from failed builds to passing ones. The later trials used the same host rendering and explored these alternatives.

| Goal | What the player can test |
| --- | --- |
| Six launch masters | A CPU and a GPU without a toleration each complete 0/6, for different reasons. Two eligible Spot Pods lose work at 5 s and finish 2/6. Owned capacity with the toleration delivers 6/6 by 17,504 ms. |
| A safe release | Two slots leave no room to roll. A third lets v3 start, fail readiness at 6 s and keep its slot. Healthy v2 delivers 1,400 later replies. |
| A trial run | A 10% split and a separate rollout yield 200 trial replies and 1,140 later v2 replies. |
| Two entrances | Shortening address lifetime from 6 s to zero raises timely service from 81.81% to 99.9%. A fiber cut leaves the Pod standing. |
| An entire region | One Pod per entrance gives 67.61%. Two each give 99.88% under the same outages. |
| Fetch the edition | With two edition Pods, reducing the configured remote hop from 120 to 40 ms raises timely service from 81.48% to 97.68%. Crossings rise from 1,338 to 1,343. |
| An export rush | A late lease, warm capacity and four workers give 0, 6 and 8 completions respectively. A package running from 19,004 to 24,504 ms is still on the motor at closing time, 24,000 ms. |
| Extra host outage | Pinning the web service to H2 raised timely service from 98.71% to 100% and kept all eight exports. |

## When is it safe to print the receipt?

[Watch Breaking news at 1×](recordings/replica-ack.mp4). Follow the first write twice. In both runs PostgreSQL commits at 45 ms. The box waiting at the writer is a copy to send. It leaves at 125 ms, crosses the fiber by 129 ms and occupies a replica drive until 132 ms.

| Confirmation | First receipt | What the customer knows |
| --- | ---: | --- |
| Local | 53 ms | The writer saved the change. Neither receipt guarantees a second copy, scoring 0/2. |
| Both sites | 144 ms | The replica returned its acknowledgement to the writer at 136 ms. Both receipts arrive after replay, scoring 2/2. |

Replay already has the key and value. It needs 3 ms of drive time and no application connection. In a contention test a reader holds one lane from 53 to 85 ms. A copy arriving at 69 ms commits at 88 ms on a single drive or 72 ms with a spare lane. The synchronous receipt moves from 100 to 84 ms. The reader delivers the revision it picked up at 53 ms in either case.

In **Two shelves**, the backlog lasts 180 ms. Replay starts at 229 ms, just as the last visitor leaves, and commits at 232 ms. That visitor reaches storage at 242 ms. In **Rae checks her work**, Rae gets her answer at 154 ms on either route. Sending her receipt to the writer changes the result from 7/8 to 8/8 correct.

Watch the two exposed fiber ends from 75 to 250 ms in the partition trial. Accepting the isolated edit commits locally at 150 ms and times out. Declining it leaves only the 45 and 330 ms commits. Losing the writer at 260 ms in the next trial looks different. Taking over at 265 ms overlaps its lease. Waiting until 320 ms is safe. A desktop comparison with `4a99467` kept all 64 outcomes across the five goals, including the same 2, 1, 8, 4 and 1 passing settings respectively.

### Following a call across regions

In **Fetch the edition**, two edition Pods with no private link deliver 3,300 of 4,050 requests on time. A 120 ms one-way link gets exactly the same score but bills 1,338 crossings. The first request runs out of time at 2,200 ms. At 40 ms the count rises to 3,956 with 1,343 crossings. The private call and return follow sampled service records. A public cut at 5–8 s, a private cut at 8–9 s and a West outage at 10–15 s affect different paths. Six calls previously marked failed before the outage now stop at 10 s when the power actually goes out.

### Inspecting a stale delivery

[Watch One tank, 100 kits](recordings/tank-delivery.mp4). The receiving clamp closes around the obsolete tank. A shared reference keeps the next delivery current. The courier no longer throws a second box off the dock for the same failure. A separate controlled **Auction Night** run read the old price at 129 ms, purged it at 137 ms and refilled it at 138 ms. The next lookup at 140 ms returned 60 instead of 80. The clamp belongs at delivery because only then can the customer compare the order.

Verification on desktop covered 3,354 tests, Svelte diagnostics, a production build, all 116 campaign goals and 19 lessons. The New Grad and Junior runs tried both failure and success across 36 and 52 goals. The build still warns about large chunks. First-time recognition of the clamp and queued copy needs a blind playtest.

## Which actions consume time?

These are simulation parameters for the puzzles. They do not predict hardware performance. The shared clock measures service and waiting separately. A longer line drawn across the floor costs exactly the same as a shorter line between the same machines.

| Work | What changed and how to observe it |
| --- | --- |
| Cache lookup, fill or explicit purge | One port serves one key per simulated ms. A miss releases the port during the origin read. The indexed lookup takes 17 ms warm and 30 ms cold. Three hits arriving at the fill commit finish one ms apart. |
| Scheduled batches | Three stamps take 9 ms to snapshot and 3 ms to publish. For a dispatch at zero the read occupies 8–17 ms, the CPU 21–321 ms and Redis 325–328 ms. A pickup at 554 ms occupies the port to 557 ms and reaches the customer at 561 ms. |
| Embedded values and indexes | In The depot opens, 20 rows take 140 ms with references and 200 ms with copied tanks. Maintaining the index adds 180 ms to either design. |
| Assembly and merge | A batch reserves the press for 12 ms. Competing page merges wait on Node.js. In the two-page test, the second waits from 18 to 23 ms and misses its deadline. |
| Upload staging and cleanup | Four chunks reach PostgreSQL at 754 ms. Four 2.5 ms writes finish at 764 ms. The last acknowledgement reaches the app at 768 ms. Deleting the abandoned 6 MiB takes 772–774.5 ms and returns at 778.5 ms. In-flight data occupies RAM. |
| Retried part edit | Repeating the same revision takes a 16 ms verification read plus 8 ms of travel. It issues zero writes and rebuilds zero engines. |

[Watch PostgreSQL at 1×](recordings/postgres-batches.mp4). The recall occupies the drive for 74 × 3 ms. One tank, 100 kits occupies it for 101 × 3 ms. Adjacent writes share smooth lift trips. Deferred copies let intervening reads take the drive. Replay samples a few commits for inspection and retains every service interval for the lift.

There are two distinct correctness questions. A cache fill becomes visible only at completion. A purge at 137 ms can still lose to an older in-flight fill at 138 ms. The Auction Night test preserves that race. Separately, an empty query makes its 16 ms round trip without reserving a drive. A cancelled request that never starts takes no CPU time. Initial stock, passive expiry, grading and inspection do no independent service. Bookkeeping inside a charged operation shares its interval. The GPU first-token measurement ends at generation.

## Balance and replay

Compared against the previous local build (`f77b5a7`) without moving targets. Across 384 campaign cache layouts, 576 upload layouts and 27,648 scheduled-job layouts, the set of winners stayed the same. The three scheduled shifts have 24, 2 and 4 wins. The earlier standalone **Full catalog** exercise changed from eight to four wins out of 48. Four builds caching twenty different products now deliver 16/20 on time. Bypassing the cold cache with the same disk and pool delivers 20/20. The campaign version has an additional CPU choice and lease limit.

These are developer playtests and automated replays. Independent saves cleared all 116 campaign goals and 19 lessons on desktop. The separate New Grad and Junior passes tried 36 and 52 failed starts and solutions. Seven crafting shifts passed at 1360 × 810 and 1550 × 950. The 1× pause and resume check measured 30 frames per second at 1.25 device scale. First-time recognition of a two-slot pair and the first stale read still need a blind playtest.

Run the following from the repository root with the game at localhost port 5173.

```sh
export YARD_URL=http://localhost:5173
node tools/art/lunar/verify-campaign.mjs
node tools/art/lunar/verify-tutorial.mjs
node tools/art/lunar/verify-new-grad-kits.mjs --desktop
node tools/art/lunar/verify-junior-kits.mjs --desktop
node tools/art/lunar/verify-cron-jobs.mjs --desktop
node tools/art/lunar/verify-crafting.mjs
node tools/art/lunar/verify-animation.mjs --desktop
node tools/art/lunar/verify-replication.mjs --shots
node tools/art/lunar/record-pace.mjs sites
node tools/art/lunar/record-pace.mjs stale
node tools/art/lunar/bake-pod-rack.mjs --verify
node tools/art/lunar/record-pace.mjs hosts
node tools/art/lunar/record-pace.mjs writes
```
