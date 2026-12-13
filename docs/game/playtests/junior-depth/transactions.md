# Public market, Worker recovery, and Auction Night

These seven goals were played in fresh Chrome sessions at 1440 × 900 and 390 × 844 with reduced motion. Each chapter started on the Junior desk. The player read the brief, first-use primer and lesson, measured the starter, inspected a failing request, changed settings with the building inspectors, then measured through the shared toolbar. Each subsequent goal used the previous installation. All six playthroughs reached their completion scorecard and returned to the Junior desk. The 160 screenshots include both widths. The simulator comparisons below use seed 7143 and fixed demand.

## Public market

The earlier market gateway accepted a design that added an unfiltered public path alongside NGINX. The new starting installation includes both routes deliberately. The opening benchmark actually sends a guest catalog request and a staff payout request through each exposed entrance. The readable payout count goes from two with unrestricted handlers to one with just a gateway rule. Removing the direct entrance and filtering NGINX passes. Restricting the public Node.js listener to catalog and listing handlers also passes with the second entrance in place. [Initial report](../../screenshots/junior-depth/public-market/1440/07-miss.jpg) · [Passing configuration](../../screenshots/junior-depth/public-market/390/11-pass.jpg)

The next requirement concerns a particular listing. Ada submits a title edit, ownership transfers to Bo, and her pending edit reaches storage afterward. A guest reads before and after Bo’s own edit. The scorecard treats each public path as a separate replay of the transfer. With a listing-owner rule checked at admission, Ada receives HTTP 200 and both intermediate readers see her obsolete edit. Only half the guest reads match the promised version. Evaluating the same ownership predicate at commit produces a 403 for Ada, a 200 for Bo, and all four reads see the correct version. Denying all writes also denies Bo and fails.

The lesson gives the prior owner, current owner, acting merchant and HTTP result together. This replaced a worksheet where denying guest reads and allowing a wrong-listing edit could produce the same aggregate score. [Ownership lesson](../../screenshots/junior-depth/public-market/1440/13-lesson.jpg) · [Former owner’s request](../../screenshots/junior-depth/public-market/390/21-failed-request.jpg) · [Final scorecard](../../screenshots/junior-depth/public-market/1440/24-pass.jpg)

## Worker recovery

Six customer changes run through two Celery process slots. The first worker interruption precedes the database effect. The second follows the effect and precedes the final broker acknowledgement. The broker, consumer slot, destination and logical operation survive as distinct fields in the trace. Late acknowledgement alone recovers all six changes, but change-2 produces a second effect when worker1/1 receives the retry from worker1/2. A durable operation receipt written with the effect suppresses that repeat. A regression also sends a retry to an independent PostgreSQL destination and verifies that the score catches the duplicate across both stores. [Early acknowledgement](../../screenshots/junior-depth/worker-recovery/1440/08-failed-request.jpg) · [Repeat on another process](../../screenshots/junior-depth/worker-recovery/390/12-failed-request.jpg)

The follow-up adds one malformed message and a customer shard that recovers at 6 seconds. Every design sends the same seven jobs. The original recovery controls remain in effect. The broker’s attempt cap and retry spacing determine how many attempts reach the open shard and whether the bad message is quarantined by 12 seconds.

| Maximum attempts and retry delay | Valid changes settled | Valid quarantined | Malformed quarantined | Deliveries | Outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| 3, immediate | 5 | 1 | 1 | 13 | change-3 exhausted its attempts at 5 s |
| 3, 2 s | 6 | 0 | 1 | 13 | Pass |
| 6, immediate | 6 | 0 | 1 | 17 | Pass with more deliveries |
| 6, 4 s | 6 | 0 | 0 | 11 | change-7 still awaits retry at close |

The first two rows were played in the browser, the final two replayed in the simulator. The two passing designs make different use of downstream capacity. [Failed shard recovery](../../screenshots/junior-depth/worker-recovery/1440/21-failed-request.jpg) · [Completed chapter](../../screenshots/junior-depth/worker-recovery/390/24-pass.jpg)

## Auction Night

The original second goal tested a closing bid before the closing control appeared. The revised opening uses three bids for one lot. A later bid repairs the final row even when Bo receives an incorrect acceptance, so both receipts and stored records matter. The second goal adds eighteen lots and a published allowance of 23 storage checks. Closing-time arrivals first appear in the last goal. [First race](../../screenshots/junior-depth/auction-night/1440/08-failed-request.jpg) · [Storage budget and lesson](../../screenshots/junior-depth/auction-night/390/13-lesson.jpg)

| Rush design with commit-time checks | Storage checks | Late replies | Reply p95 | Outcome |
| --- | ---: | ---: | ---: | --- |
| Independent handlers | 27 | 0 | 65 ms | Over storage allowance |
| One queue | 23 | 19 | 730 ms | Unrelated lots wait too long |
| Per-auction queues | 23 | 0 | 60 ms | Pass |

The independent and keyed rows were played in the browser. The global queue was also measured through the installed simulator and appears in the matched lesson. At the bell, Bo’s bid reaches the app at 4,980 ms and can reach storage after the 5,000 ms cutoff. The expected receipt is **Closed**. A generic rejection or an **Outbid** response also fails the receipt contract. The trace reports arrival, read, storage decision, winner and response. The final goal allows independent handlers or per-lot ordering when the promised outcomes hold. [First failing budget trace](../../screenshots/junior-depth/auction-night/1440/17-failed-request.jpg) · [Closing receipt](../../screenshots/junior-depth/auction-night/390/26-failed-request.jpg) · [Completed chapter](../../screenshots/junior-depth/auction-night/1440/29-pass.jpg)
