# Charging the two Node.js readers

**Try 0.5 ms to prepare a read and 0.5 ms to pack its result.** In a simulation experiment against `30cb7a3`, this preserved every measured grade while giving each reader a real queue. The experiment ran in memory. The playable build still has its original timings.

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

## What a player would see

On Landing day the indexed hybrid still gets 100% with 32 updates and 96 lookups. Eight simultaneous visits queue up to 3.5 ms at each reader. Each CPU spends 48 ms working over six seconds. The last crew takes 178.5 ms instead of 178. Clone first skips Filter on 16 full trays and falls to 66.67%. Filter first passes.

A separate stress test used one workshop with 256 members and 200 simultaneous Filter visits at 800 ms, repeated at 1,700 ms. All 200 repeat visits hit Redis. With free CPUs every reply took 18 ms. At 0.5 ms per stage, the repeat visits took 108.5–208 ms and 184 met the deadline. A queue at Node.js can matter even when every lookup hits.

## Migration checks

Keep the original save pins and thresholds. Enable the budget through the application profile. Determine whether Filter has a matching workshop before scheduling a probe. An empty selector with Redis installed otherwise calls back after the intended handoff. Record CPU start, finish and wait separately from storage work for replay.

At 0.5 ms the first Filter → Clone handoff moves from 824 to 824.5 ms and delivery from 908 to 908.5 ms. The warm probe moves to 1,704.5–1,714.5 ms. The first full tray exits at 4,424.5 ms and arrives at 4,428.5 ms.

Of 219 targeted tests, all passed at baseline. Either 0.5 or 1 ms moved 15 timing assertions across [launch-chain](../../app/src/lib/pallet/works/__tests__/launch-chain.test.ts), [launch-evidence](../../app/src/lib/pallet/works/__tests__/launch-evidence.test.ts), [module-trace](../../app/src/lib/pallet/works/__tests__/module-trace.test.ts), [case-playback](../../app/src/lib/pallet/works/__tests__/case-playback.test.ts) and [evidence](../../app/src/lib/pallet/works/__tests__/evidence.test.ts). Anchor visual checks to the observed marks. Recheck [campaign playback](../../tools/art/lunar/verify-campaign.mjs) at the first handoff and the 28 and 88 ms lateness checks.
