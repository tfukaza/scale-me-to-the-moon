# Keys, checkpoints and unfinished orders

Desktop Campaign, December 16, 2026. Three first-time agents independently checked the depot, Launch control and navigation. Follow-up agent runs used fresh Chromium profiles. Independent human feedback remains open.

## A key on the pallet

[Watch Kit 0 on three installations](recordings/row-keys.mp4). All three use the tank index. Look at the second well at 1 s, 3 s, 7 s and 11 s.

| Tank field | Node.js | Stored row | Kit 0 at delivery | Complete in 200 ms |
| --- | --- | --- | --- | --- |
| Tag | Skip | One pip | Missing tank at 32 ms | 16/32, all lists |
| Tag | Join master | One pip | Tank 1 v1 at 56 ms | 10/32 |
| Embed and wait | Skip | Actual tank | Tank 1 v1 at 32 ms | 32/32 |

The key is valid stored data. The empty delivery well with red clamps means the customer did not receive the tank. Following the key costs 24 ms and takes time away from other customers on the same database. The next recall makes the cost of changing the copies visible.

In the first goal the agent initially saw the same lone cone in Stored row and Delivery. Now the saved row carries one of the three metal keys from Six launch crews. The save confirmation still contains the cone alone. Step through blueprints 19, 18, 17 and 18. The second well shows two, one, three and one pips. Stored row stays selected. Moving to a list without that view falls back to Delivery.

In the recall, Kit 216 left with an empty read pallet. Its saved row held key 1 and its delivery at 256 ms held the striped v2 tank. A list order specifies a tank key and returns the five newest matching cones. It previously showed a v1 tank as the query even after the v2 edit. A real Update still carries the part. [Compare saved v1 with a fresh master](depot-revisions.md).

![A numbered plate for linked row 2 and a one-pip tag for shared tank 1](art/linked-key.png)

The independent New parts board at `/campaign?chapter=product-catalog&goal=1` tests two references in one row. With Linked row, Tag and Join master, Kit 2 fetches its capsule and array from row 2 and its tank from master 1. All three kits took 88 ms each. The plate and its legend survive stepping from row 2 to 1 to 0 and back. The two occupied wells were pixel-identical on return. The two-pip plate can resemble a pause symbol when seen alone. Its position, neighboring keys and caption help.

A reference occupies a typed [inspection well](../../app/src/lib/game/resources/order.ts). It adds nothing to the requested or delivered parts. [Storage](../../app/src/lib/pallet/works/records-core.ts) and [lookup](../../app/src/lib/pallet/works/records-queries.ts) supply the keys. The [shared painter](../../app/src/lib/pallet/works/record-key.ts) draws existing pips or numbers on one blank plate in the cargo register, dock and inspector. The normal matching, costs and clock still determine the result.

## Carrying a real build

On Launch archive, open goal 2, return to goal 1, increase Site A to 2×, finish and choose Next goal. Previously the preview saved 1× A and silently replaced the 105 ms winning configuration. Only three builds finished in the next rush. Now the 2× host follows the player and finishes 13.

Opening a goal updates Continue. An edit or first win saves the equipment and its placement as a pair. An unedited preview inherits the latest earlier checkpoint, including after reload. A visit to goal 3 followed by Continue campaign restored goal 3 with Site A at 2×. The separate Tutorial save left it there.

An intentional 3× edit in goal 2 survived another win in goal 1. Next goal displayed **Build restored**. Scenarios → Try prior build brought back 2× and an unwired RabbitMQ at the original location. Undo and reload restored 3× and the empty site. Earlier saves contain no indication of whether they were previews, so they remain intact. Try prior build is available for these saves as well.

Control room reproduced the same problem. A preview previously replaced a 4,800-token solution with the 9,000-token starter. Rechecked with the local Celery module on Node.js, checks together, two main slots and Redis connected to Celery. The next goal kept all four choices. The last ID took 1,472 ms. Issuing on enqueue and checking every 250 ms yielded 117 GETs and 12 correct outcomes. Reload kept the win. Pause held the playhead at 63.41 ms for 317 ms of wall time. Resume advanced it to 71.75 ms at 1×.

## Where is the eighth order?

The [archive report](../../app/src/lib/pallet/works/senior-video-orders.ts) now compares ready builds with the full offer at closing time. The [same workload counter](../../app/src/lib/campaign/class-run.ts) counts fractional arrivals and rushes for the archive and the render farm. Nonzero groups explain the rest. The target appears separately as a lower bound.

| Launch archive goal and design | Ready | Awaiting receipt | Unfinished after receipt | Failed before receipt |
| --- | ---: | ---: | ---: | ---: |
| 1, Site A 1× | 7/8 | 1 | 0 | 0 |
| 1, Site A 2× | 8/8 | 0 | 0 | 0 |
| 2, Site A 2× | 13/72 | 4 | 0 | 55 |
| 6, Starter | 161/174 | 0 | 9 | 4 |

Model 605 arrived at 19,750 ms. In a diagnostic extension its receipt arrived at 20,039 ms on 1× A. The actual goal ends at 20,000 ms. Doubling A returned it at 19,926 ms. Blueprint p95 improved from 240 to 105 ms. The diagnostic extension did not affect grading.

## Launch control review

The first click on an empty H1 bay produced “Fixed equipment.” The same spot on H2 opened power settings. **Next experiment** Put the minimum Pod stamps on the Node.js controller. Let a rack reveal the controller, with both hosts showing where the scheduler will place the request. Keep power controls separate. Stamping a particular empty slot would imply host pinning.

One base Pod served 59.49% on time. Two reached 100%. The next goal reached 69.13% with Pack and On demand, 92.21% with Warm and 100% with Warm and Host at the same 3.88 credits. A third goal won with two pending requests. In a simulator replay of goal 5 at 17 s, desired was two and ready was three during scale-down. Show observed states separately. At 1024 × 500 H2's power tap required scrolling or keyboard focus.

## Coverage and limits

- The navigation agent opened 75 unique goal URLs in 17 Campaign scenarios and all 20 Tutorial lessons. The 116 practice boards have their own menu. This inventory checks reachability. It does not certify a full playthrough. Launch archive and Control room are the Campaign counterparts of Video Site and Agent platform.
- In Tutorial 20, Local or dedicated, the agent observed one timely lookup with one floor at 1× CPU, zero with one floor at 3× and four with three floors at 1×. See [the matched $24/hour runs](local-teaching.md#what-the-new-lesson-teaches).
- At seed 7143 the depot agent compared all 48 settings across four goals. Renaming and reordering the cards and changing only the grading threshold preserved measurements. The archive reviewer checked 30 runs across all six goals. The closing count left replay marks and scores unchanged. The final shortened report was rechecked on goals 1, 2 and 6.
- Desktop checks included 1440 × 900, 1376 × 808 and 1024 × 768 resized to 860 × 680 at 1.25 device scale with reduced motion. At the smaller sizes the cone and key shared a three-physical-pixel grid. The clip is 360 frames at 30 fps and 1280 × 800. The models atlas verified, both shared suites passed all 12 checks, Svelte reported zero errors and warnings and production built with a large-chunk advisory.
