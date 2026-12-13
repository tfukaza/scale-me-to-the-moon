# Blog data, Size the request path, and Shared compute

I played all eight goals from the Junior desk in two fresh Chromium saves, at 1440 × 920 and 390 × 844. Each run started at the brief, included the primer and lesson, measured the initial or inherited board, opened the failing trace, changed an installed policy in its inspector, and measured again from the toolbar. I followed **Next goal** with the same installation and returned to the Junior desk after each chapter. The worked examples and regression tests use deterministic demand and seed 7143. All times below are simulated.

## Blog data

The old import and surge were optional replays. The standard path allowed an indexed normalized schema to pass browsing and the rename without exposing the cost of a read or write. The import, surge, and correction are now the three graded events. Both stores are connected to the opening installation so the player can change the data model without repeating a wiring lesson. The Node.js publishing-store selection determines which store serves traffic.

| Goal | Observed decision and customer outcome |
| --- | --- |
| Import the editorial archive | With an author feed index, 24 of 34 publishes met 200 ms. Post 145 arrived at 624 ms and committed at 830 ms. Disabling index maintenance brought all 34 in on time, with the slowest exactly at 200 ms. The tradeoff was more records examined on the occasional author feed. |
| Publish the featured author | Carrying the unindexed PostgreSQL design into the 180-reader surge delivered 6.63% of post pages and 0% of author pages correctly within 200 ms. In the indexed comparison, a PostgreSQL join and an application-resolved MongoDB reference each delivered 38.55% of post pages on time. Using the indexed MongoDB layout with a copied byline met both read deadlines and the publish deadline. Each post needed one modeled record lookup. |
| Rename a prolific author | The carried embedded layout confirmed the rename in 3 ms, touched 74 records, and served eight stale post pages. Post 72 shows the returned and expected byline versions. Waiting for every copy moved confirmation to 528 ms in the measured lesson. Switching to indexed MongoDB references made the rename one write, gave the editor a 3 ms confirmation, and eliminated stale reads. Indexed PostgreSQL also passes the same contract in the installed-board regression. |

The slow publish, late feed, and stale page can each be opened from the corresponding failed scorecard. The layout comparison deliberately gives equivalent indexed normalized designs equal work in this model. [Import receipt](../../screenshots/junior-depth/blog-data/1440/08-g1-baseline-trace.jpg) · [Mobile surge comparison](../../screenshots/junior-depth/blog-data/390/15-g2-comparison.jpg) · [Byline trace](../../screenshots/junior-depth/blog-data/1440/28-g3-baseline-trace.jpg) · [Completed chapter](../../screenshots/junior-depth/blog-data/390/35-desk-completed.jpg)

## Size the request path

The four former single-control drills are now two customer workloads. Both offer the same sixteen eight-byte requests, each needing one CPU-second. The capstone changes the deadline and gives every resource a price. Each request has an arrival time, a server-arrival time if it crossed the link, and a completion time if admitted and finished.

| Goal | Observed decision and customer outcome |
| --- | --- |
| Serve the paced batch | Four groups arrive 250 ms apart. Increasing the link to 128 bytes/s drains the four send slots before the next group, but two CPU threads still finish all sixteen late. With 16 threads and 16 app slots, all sixteen finish by 2 s. |
| Absorb synchronized arrivals | The unchanged design admits four of the sixteen simultaneous requests. Twelve are refused before transmission. Increasing the send buffer to 16 lets the entire batch reach the existing app and finish on time. The worked comparison also uses four app slots to show refusals after transmission. |
| Size the request path | The inherited board completes all sixteen for 20 credits against the new 17-credit ceiling. The failure opens the itemized lease. With 64 bytes/s, 16 send slots, 8 app slots and 8 threads, the observed lease drops to 12 and the last reply lands exactly at 3 s. The installed-board regression also qualifies a 16-credit design with the last reply at 2.43 s. |

The lesson holds the queues and CPU fixed and changes only the link speed. Its two leases cost 18 and 20 credits, so the taught comparison leaves a real budget decision on the challenge. The two valid leases have different deadline headroom. A result with every request delivered can still identify a budget miss and open its four line items. [Synchronized arrivals](../../screenshots/junior-depth/request-path/1440/18-g2-baseline-trace.jpg) · [Itemized lease](../../screenshots/junior-depth/request-path/1440/27-g3-baseline-trace.jpg) · [Capstone result](../../screenshots/junior-depth/request-path/1440/32-g3-chosen-result.jpg) · [Mobile chapter completion](../../screenshots/junior-depth/request-path/390/36-desk-completed.jpg)

## Shared compute

The old timing switch changed both the premiere’s start and its total reader count. Each revised forecast contains the same 45 regular readers and 85 premiere readers, comprising ten advance readers and 25 groups of three ticket buyers. Each preview takes one uninterrupted second. The only demand change is moving the ticket-buying groups 400 ms earlier.

| Goal | Observed decision and customer outcome |
| --- | --- |
| Schedule work before opening | With all three workers serving readers, zero previews were ready. Reserving two slots and lending them once idle finished two regular previews and four premiere previews by 2 s. All 85 premiere readers received replies within 300 ms for three credits. |
| Move the ticket rush earlier | With the same three-worker policy, previews still met their deadline but only 11 of the same 85 premiere readers received timely replies. Reader 12 arrived at 1.6 s and received a reply at 2 s. The worker trace shows that preview 3 still held worker 1 and preview 4 still held worker 2. A fourth worker kept the preview promise and restored 85 timely replies. |

The early-rush lesson holds the three-worker lease fixed. Lending two reserved slots serves 11 readers on time. Reserving three lets more previews begin immediately and serves 80 on time, one short of the promise. Both examples leave the player a decision. The schedule in the evidence window records what each slot actually held at rush onset. The earlier goal retains its three-credit ceiling, so buying the larger pool there misses the original promise. [Opening result](../../screenshots/junior-depth/shared-workers/1440/12-g1-chosen-result.jpg) · [Early ticket holder and worker schedule](../../screenshots/junior-depth/shared-workers/390/20-g2-baseline-trace.jpg) · [Final scorecard](../../screenshots/junior-depth/shared-workers/1440/21-g2-chosen-result.jpg)

All three chapters use a skippable first-use primer, one lesson path, and the same toolbar Measure control. The lessons compare installed designs. The grader accepts any design satisfying its stated deadlines, costs, and correctness requirements. [Installed-board comparisons](../../../../app/src/lib/campaign/__tests__/depth-capacity.test.ts)
