# Charging the two Node.js readers

**The launch boards now charge 0.5 ms to prepare a read and 0.5 ms to pack its result.** Each participating CPU has its own queue. The [desktop recording](recordings/reader-cpus.mp4) follows one order on two parallel readers, then the same order on a Filter → Clone chain.

## What ran

I used [FeedService](../../app/src/lib/factory/feed-service.ts) with one [ModuleHost](../../app/src/lib/game/resources/module-host.ts) lane per participating reader. Reserve on arrival, release during Redis or PostgreSQL, then reserve again when the result reaches Node.js. With no Redis, both readers prepare the existing shared SQL batch. With Redis, each branch packs independently and the reply waits for both. A chain hands off after packing. A full tray skips the downstream CPU entirely.

I replayed seed 7143 for six seconds per layout with the existing 200 ms deadline. The sweep used one orientation per layout, both chain orders, side-by-side readers and each reader alone. It varied the applicable workshop size masks, cache, row key and index. It omitted mirrored bays and redundant controls on Clone alone.

| Prep and pack, each | Changed grades out of 4,672 | First launch wins / 784 | Landing day wins / 784 | A workshop doubles wins / 3,104 |
| --- | ---: | ---: | ---: | ---: |
| Original | 0 | 16 | 4 | 2 |
| 0.5 ms | 0 | 16 | 4 | 2 |
| 1 ms | 6 | 16 | 4 | 2 |
| 2 ms | 93 | 16 | 4 | 2 |
| 4 ms | 137 | 16 | 4 | 0 |
| 8 ms | 150 | 16 | 2 | 2 |

Through 2 ms the same layouts won. At 1 ms only six losing growth layouts changed their timely percentage. At 2 ms the first SQL packet reaches PostgreSQL at 810 ms, exactly when the service round opens. The round runs before the delivery, so that packet waits another 10 ms. Staggering later probes can also turn misses into hits. This is why larger costs sometimes help.

## What changed on the floor

On Landing day the indexed hybrid still gets 100% with 32 updates and 96 lookups. Eight simultaneous visits queue up to 3.5 ms at each reader. Each CPU spends 48 ms working over six seconds. The last crew takes 178.5 ms instead of 178. Clone first skips Filter on 16 full trays and falls to 66.67%. Filter first passes.

A separate stress test used one workshop with 256 members and 200 simultaneous Filter visits at 800 ms, repeated at 1,700 ms. All 200 repeat visits hit Redis. With free CPUs every reply took 18 ms. At 0.5 ms per stage, the repeat visits took 108.5–208 ms and 184 met the deadline. A queue at Node.js can matter even when every lookup hits.

## Migration checks

The [launch profile](../../app/src/lib/pallet/works/junior-line.ts) opts into the budget. Original saves and targets still work. Compared with `c2d993a`, all 4,672 numeric grades and all 22 winning designs stayed the same. Two losing Growth layouts gained one incomplete tray at 5,998.5 ms when the empty Filter stopped probing Redis. Both still score zero.

At 804 ms the two CPUs prepare the first visit and seven more wait at each. The spindle comes to rest at 808 ms. The first packet reaches SQL at 808.5 ms and waits 1.5 ms. While the two chambers read, other visits can use the CPUs. Both pack from 834 to 834.5 ms. The first reply then takes 4 ms. The late crew on a direct-only build sees 180.5 ms of database wait and misses the deadline by 88.5 ms.

At 0.5 ms the first Filter → Clone handoff moves from 824 to 824.5 ms and delivery from 908 to 908.5 ms. The warm probe moves to 1,704.5–1,714.5 ms. The first full tray exits at 4,424.5 ms and arrives at 4,428.5 ms.

[Reader cost tests](../../app/src/lib/factory/__tests__/feed-reader-cost.test.ts) exercise an independent sensor stream, unequal queues, repeated cache hits, uncharged profiles and a delayed order that crosses a publication. The [module tests](../../app/src/lib/pallet/works/__tests__/module-trace.test.ts) check the spindle separately from the read chamber. [Campaign playback](../../tools/art/lunar/verify-campaign.mjs) compares the late crew's total and deadline with the actual SQL wait, then follows a handoff using its journal time.
