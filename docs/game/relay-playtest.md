# Where did the request stop?

Desktop Campaign playthrough on December 16, 2026. These are agent observations. Independent human feedback is still open. The boards below use the reorganized course in the working checkout. They do not establish a full course pass.

## Mission relay

**December 17 follow-up.** [Follow group 32](scripts/mission-relay.md#follow-a-cached-address) on the new dock clock. After the expiry correction the six-second starter gives 83.24% and zero seconds still gives 99.90%. The figures below describe the previous build.

At 150 reads/s a single cut can make two different failures look identical. A client still using a bad address never reaches a working Pod. A client sent to the surviving region may find every Pod busy. The old result marked Crews for both.

![West is dark and the waiting pallets and 52 losses are at East](art/mission-pressure.png)

Pause at 11,100 ms with two West Pods, one East Pod, weighted routing, zero TTL and direct reads. The trays at East represent accepted requests waiting for service. The red count is the local burst of refusals. Rewinding to 10,263 ms clears it. One millisecond later the first loss in that burst appears. Pausing held the clock at 11,012.04 ms for 320 ms of real time. Resume advanced it to 11,232.87 ms.

The complete shift has 2,550 requests. East received 2,025. Of those, 63 began immediately, 1,250 waited and 712 were refused. The first interrupted return, #453, remains in Receipts. The result now points to #493 at 5,264 ms because refusals at East explain most misses. Service admissions are counted before the journal samples events. Public and private services on the same host have separate counts. No service times, routes or scores changed.

An independent agent compared 15 designs against the Campaign grade. This slice groups requests by **dispatch during the 10–15 s blackout**. A timely response can arrive just after power returns.

| West / East Pods | DNS | Reached East | Waited | Refused | Timely in this group | Whole shift |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2 / 1 | Weighted, 0 s | 750 | 455 | 294 | 456 | 71.96% |
| 1 / 2 | Weighted, 0 s | 750 | 0 | 0 | 750 | 95.53% |
| 2 / 2 | Weighted, 0 s | 750 | 0 | 0 | 750 | 99.88% |
| 2 / 2 | Failover, 1 s | 690 | 0 | 0 | 690 | 93.96% |

Moving one Pod at the same 2.1 credits changes which outage is expensive. During the shorter 2–4 s East fiber cut, the single West Pod admitted 191 with a wait and refused 108 of the 300 arrivals. With four Pods and a one-second failover cache, 60 reads used a stale West address during the blackout. The whole shift finished at 2,396 timely reads, one short. The result still points to DNS.

Desktop play from the beginning of the scenario confirmed the following.

1. Lowering the TTL in An old address moved 81.81% to 99.90%.
2. Two Pods at both ends carried One surviving entrance at 99.88%. Dropping one at East reproduced 71.96% after reload.
3. The signed edition rejected direct answers. Over the 40 ms circuit, a single Edition Pod refused 1,583 of 3,971 arrivals. The ticket named Editions and #31. Two Edition Pods raised 34.25% to 97.68%.
4. The last revision at 200 reads/s fell to 26.59%. A third Edition Pod only reached 43.41%. A third East entrance Pod as well gave 97.70% at 10.99 credits with 1,794 crossings and opened Staff. A refusal names where the remaining deadline ran out. It does not prove which upstream wait spent it. Compare the remaining time on arrival in a future pass.

## What the kit costs

A first-time agent played four goals in The blueprint depot, six in Six launch crews and four in Junior Assembly shift. Across 340 measured builds, no winner passed the next goal unchanged within its sequence.

- In The blueprint depot the first batch took 140 ms without an index and 320 ms with one. The next batch began at 2/32. Indexing reached 10/32 and skipping a redundant master read reached 32/32. In the revision round a fast 3 ms update left one stale kit. Reading the master changed #216 from v1 to v2, increased the lookup from 32 to 56 ms and served 10/10. The final burst served 10/32 with the join. Skipping it yielded 30/32. Waiting for embedded copies took 222 of the allowed 240 ms and delivered 32/32. Reload retained the build. The version changes are still much clearer on the well than on the tank.
- In One shared nozzle, copy the cone, engine and tank, keep a key to the nozzle and press on order. One write plus two fiber hops cost 15 ms. Reading rocket and nozzle takes 32 ms. The last rocket arrives in 232 ms. The previous 72 ms warmup used to replace the save when the clock advanced one millisecond. The compact ticket and inspection now agree. At 139–142 ms the write is still the last step. At 143–219 ms the save receipt stays up. A new order appears at 224 ms, a busy disk at 228 ms, the two-row lookup at 260 ms and the engine press at 300 ms. Rewinding to 144 ms restores the receipt.

![The saved nozzle, two rows per rocket and the matching compact receipt](art/nozzle-save.png)

- Assembly shift explores scheduling. One four-slot Pod finishes a single kit in 6,004 ms. Ten single-slot Pods need 11,004 ms but deliver all ten in the next round. On the last convoy two four-slot Pods, four two-slot Pods and five two-slot Pods delivered 3/5, 4/5 and 5/5 respectively. There is a shortcut. Request ten Pods throughout and change only slots per Pod to 4, 1, 4, 2. That wins with 8, 0, 8 and 5 pending, all at 6.2 credits. A second workload competing for the same slots could test whether reserving space matters. The host is already paid for.

## Launch control

A second first-time agent played all six Junior goals. A follow-up run repeated the host and zone incidents with the current desktop controls, including pointer, keyboard, Undo and a reload at 1024 × 706.

| Goal | Observation |
| --- | --- |
| First shift | Two base Pods raised 59.49% to 100% for 1.32 credits. |
| H1 loses power | Carrying two Pods yielded 69.13% with two pending. A warm H2 gave 92.21% with two starting. Host placement reached 100% on the same 3.88 credit lease. H1 alone lost power at 6 s. H2 in A could run. |
| One power supply | Both hosts on A gave 30.67%. Moving the H2 tap to B gave 97.21%. Undo restored 30.67%. Enter restored B and four copies met 99.95% with two pending during the outage. |
| Timed lease | Warm exceeded the 3.40 credit target. Changing the timer from 6–12 to 6–16 to 4–16 s gave 72.43%, 91.10% and 99.93%. The last cost 3.32. |
| Follow load | Four fixed copies on demand cost 8.74 against 7. Two with a cap of three reached 92.69%. A cap of four reached 97.23% at 6.98. |
| Final shift | Carrying the last setup gave 81.02%. Four warm copies cost 5.68 against 5.60. Four timed for 1–26 s achieved 100% at 5.52. |

The power taps can be changed on the board. Base Pods still uses numbered options. Reuse the stamped Pod control with one projected run for both hosts. Distinguish the chosen minimum, current scaling request, starting Pods and pending Pods. A dark host must stay dark during a preview.

## Control room

Played all four Staff goals on desktop. Request labels now keep the same part name and number through intake, local work, queue dispatch, storage and the token breakdown. Fin #3 took two 80 ms Node.js batches, waited 20 ms between them and was saved in 248 ms for 200 tokens.

1. With every job on Celery the starter spent 9,000 tokens, including 3,600 on fin jobs. I placed Redis, wired it to Celery, fitted the local Celery module on Node.js, ran checks together and added a second main slot. The 12 jobs took 4,800 tokens. Worst support and review times fell from 1,426 and 2,922 ms to 790 and 1,472 ms.
2. Issuing the ID at completion took up to 1,472 ms. First byte reported 0 ms but produced 36 unknown IDs. Slowing polls from 100 to 250 ms dropped GETs from 174 to 126 and left every 404. Issuing on enqueue at 250 ms reached 110 ms for the slowest ID, 117 reads, zero unknown IDs and 188 ms to observe the last result. Check the physical cost of the initial acknowledgement separately.
3. Support took 1,558 ms on the carried design. Routing capsules to an express slot moved the bottleneck to local Fin #5 at 886 ms. Doubling API capacity reached 418 ms with no provider retries at 48 per hour.
4. Confirming at pickup lost two jobs. Confirming after work with three attempts recovered both, but repeated five checks in RAM. PostgreSQL checkpoints preserved all five, reduced tokens from 7,800 to 6,800 and recovered in 500 ms. Undo and reload preserved the measured distinction.

![The interrupted tank check shows two saved steps and a retry on the same order](art/crew-retry.png)

At 462 and 464 ms the ticket showed one then two of three checks in PostgreSQL. At 656 ms it named the interrupted tank check, two saved steps and a 500 ms retry. The second review lost a tool call at 1,512 ms with three already saved. The first completed its third check at 1,562 ms and saved at 2,174 ms. Six observers saw completion 104–180 ms later. Rewinding to 656 ms restored the correct count.

## Verification boundary

Desktop only. The 68 focused checks and the separate 252-check agent run preceded the shared test migration. The final desktop changes passed Svelte checks and a production build with a 686 kB client chunk warning. No full run of the reorganized course is implied. Keep application trials separate from the current framework suite.
