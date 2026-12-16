# Waiting for storage

I played on desktop Chromium at 1× in disposable saves, then paused and rewound the handoffs at 1360 × 810 and 1.25 device pixels per CSS pixel. Times below are simulated. The storage changes preserve service times and grades.

## Where the next tray goes

| Floor | What changed on the floor | Measured result |
|---|---|---|
| Twelve different kits | One drive held the first order from 13 to 45 ms. At 44.99 ms trays 1 and 2 waited on the PostgreSQL apron. At 45 ms tray 1 moved onto the rollers. The next tray descended 7, 3 and 0 pixels above rest at 45, 47 and 49 ms. | One drive served 3/12 on time. Two served 12/12. The second drive took tray 1 at 28 ms, while the first was busy, and released it at 60 ms. |
| Two owners | A loaded carton waited at 26.5 ms and entered the hoist at 42.5 ms. The seal stays at v2 across the handoff. | A waiting write carries the proposed edition. Waiting reads travel empty. |
| One busy blueprint | All four drives worked at 62 ms. The visible keys were 5, 4, 3 and 2. Request 27 for record 61 waited until 862 ms and used drive 0 through 866 ms. | The stale build scored 124/162. Changing the last two settings from 0 to 1 scored 162/162. Picking a tray up locally adds no second fiber trip. |
| Three kits, two slots | A copy stored at 62 ms with 20 ms to live left Redis at 82 ms, before the next caller at 95 ms. The 1× replay crossed the expiry between 78.2 and 92.32 ms. Review indicated Redis and named the expired kit. | Short expiry scored zero hits. With long retention FIFO scored one and LRU scored two. At 287 ms FIFO held keys 1 and 2, LRU held 0 and 2. |

The PostgreSQL apron supports waiting trays even when the drawer retracts. The fiber jack and the apron occupy different positions on the same grid. Four viewport and density combinations check cable clearance. The drive, cache and routing regressions live in `disk-lanes.test.ts`, `cache-stock.test.ts`, `path.test.ts`, `kit-path.test.ts` and `loom.test.ts`. Rebuild verification uses `node tools/art/lunar/bake-vault.mjs --verify`.

## Two at the gate

I tried [the extra shift](http://localhost:5173/campaign?chapter=morning-edition&goal=2&extra=1) before checking the reference design. One slot dropped requests at the Node.js intake at 4 and 105 ms. A second floor admitted both, but only six of eight kits were right. Rae received v1 from the replica after a save. Sending requests with receipts to Primary and keeping public reads on Replica cleared all eight at cost 7. One floor with two waiting places also cleared at 7. Sending both groups to Primary scored only 2/8. Admission, freshness and capacity all mattered.

## Placement

In the launch tutorial a click at (450, 435) on a 1366 × 768 desktop now places the nearby visible dock on the edge. A distant click at (853, 370) leaves the preview unbuilt and signals the valid side. I checked at densities 1 and 1.25. Keyboard placement on the first server board kept offsets (−2, −4) through a resize from 1360 to 1320 pixels and back before confirmation. Both cut controls remained reachable at 860 × 600 and 1024 × 650. On Premiere the S3 cut remained clickable after a move and resize to 1024 × 650.

`node tools/art/lunar/verify-construction.mjs` covers construction and reload at densities 1.25 and 2, including a first server repair from 0/3 to 3/3 and removal of a dormant strand on Premiere.

## Mounted machinery

The local Node.js foundation occupies a four-tile square. Its ground projects to 192 × 112 native pixels with the same spindle and socket centers as before. `node tools/art/lunar/bake-local.mjs --verify` checks its dimensions, depth order, motion and sheet contents. On [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1), moving from one floor to three raised timely lookups from 1/4 to 4/4. An 88-pixel rise preserves more of the lower Blender and film reels than the first 72-pixel trial.

On [Scan rush](http://localhost:5173/campaign?chapter=upload-intake&goal=2&extra=1), I compared the local press at 86 ms with the remote press at 50 and 240 ms. The mounted assembly fits the socket within 77 × 80 native pixels. The standalone press uses 100 × 108 across its normal and urgent poses. The standalone Celery now sits on a 4×4 foundation. The stacked hosts have steel supports under each upper floor. The 1× recording shows all three without clipping the top spindle.
