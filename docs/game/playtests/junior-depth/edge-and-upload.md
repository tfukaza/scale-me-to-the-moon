# Edge assets and Upload intake

Both chapters were played from the Junior desk in fresh Chromium saves at 1440 × 920 and 390 × 844. Each playthrough opened the brief, technical primer, measured lesson and equipment inspector, measured a failing design, opened the failed request, then passed and carried the same installation into goal two. The last scorecard returned to the Junior desk with the chapter marked complete. The screenshots follow the actual UI in sequence. [Edge desktop](../../screenshots/junior-depth/edge-cdn/1440) · [Edge mobile](../../screenshots/junior-depth/edge-cdn/390) · [Upload desktop](../../screenshots/junior-depth/upload-intake/1440) · [Upload mobile](../../screenshots/junior-depth/upload-intake/390)

## Edge assets

The earlier lesson compared purging and versioning at one location where both won. The graded workload introduced a far edge and a delayed purge that learners had never observed. The redesign makes the client’s ability to change its reference part of the contract. The two goals use the same thirteen viewer requests and the same publication and purge schedule. In goal one the reader scans a printed ticket. The organizers allow one second to propagate the correction. In goal two the app can immediately publish a changed link, and a reader must see the new venue from publication onward.

| Client and policy | Current replies | Corrections outside the allowed window | Replies within 100 ms | Origin fetches | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Ticket, immutable link | 8/13 | 3 | 10 | 3 | Miss |
| Ticket, purge stable link | 12/13 | 0 | 8 | 5 | Pass |
| App, inherited purge | 12/13 | 1 | 8 | 5 | Miss |
| App, publish versioned URL | 13/13 | 0 | 8 | 5 | Pass |

The failing ticket scan at 5.3 s still requested Poster-v1. Under the app contract the 4.3 s far-edge hit returned v1 in 50 ms before its scheduled purge at 5 s. With a new reference the same reader incurred a cold miss, waited 270 ms and received v2. The first failed request appears at the top of the trace. Both lessons show origin work alongside correctness. The eight-second simulation publishes at 4 s. The near purge is immediate and the far purge takes one simulated second. Those timings belong to the workload. [Ticket trace](../../screenshots/junior-depth/edge-cdn/1440/09-failed-request.jpg) · [App trace](../../screenshots/junior-depth/edge-cdn/390/18-failed-request.jpg) · [Final scorecard](../../screenshots/junior-depth/edge-cdn/1440/21-pass.jpg)

## Upload intake

The earlier queue-size exercise counted admitted files and worker completions. Creators now submit a body, receive a job ID, immediately poll its status, and retrieve a finished preview. In the opening run four creators send small images. All four files finish even when issuing the receipt on the first byte makes every initial poll return 404. Issuing it after durable handoff gives four usable receipts within 500 ms of the final byte. The two Celery slots finish the batch by 2.5 s.

The second run keeps this receipt policy, overlaps four video transfers, and interrupts Retake.mov after 6 MiB. The memory budget applies across all active request bodies. The client restarts interrupted transfers and the organizers require their partial staging to be reclaimed.

| API policy | Peak body memory | Staging writes | Abandoned staging | Pollable receipts | Complete files ready | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Whole body | 34 MiB | 3 | 0 MiB | 3/3 | 3/3 | Miss |
| Stream, retain partial | 8 MiB | 25 | 6 MiB | 3/3 | 3/3 | Miss |
| Stream, discard partial | 8 MiB | 25 | 0 MiB | 3/3 | 3/3 | Pass |

The model transfers 2 MiB per active client per 250 ms tick. A whole-body receiver stages one write per completed file. A streaming receiver writes each chunk and uses one chunk of working memory per simultaneous transfer. Retained partials stay on disk until reclaimed. A worker can publish only a complete body. A successful response can therefore still fail the memory or cleanup promise. The scorecard names the file that crossed the memory cap or left staging behind. Its per-file rows distinguish final byte, first receipt, first status poll, and ready time. [Initial 404](../../screenshots/junior-depth/upload-intake/1440/09-failed-request.jpg) · [Memory trace](../../screenshots/junior-depth/upload-intake/390/18-failed-request.jpg) · [Abandoned file](../../screenshots/junior-depth/upload-intake/1440/22-failed-request.jpg) · [Final scorecard](../../screenshots/junior-depth/upload-intake/390/25-pass.jpg)

Fresh direct goal-two links were also opened at 390 px. Choosing a poster policy or upload body policy, closing the inspector, and reloading preserved that setting. [Restored Cloudflare policy](../../screenshots/junior-depth/edge-cdn/390/direct-reload.jpg) · [Restored Node.js policy](../../screenshots/junior-depth/upload-intake/390/direct-reload.jpg)

The older upload acknowledgement setting is mapped to the corresponding receipt policy on saved boards. Focused tests exercise the printed-link regression, premature or late receipts, concurrent byte totals, and the disconnected upload. [Regression tests](../../../../app/src/lib/campaign/__tests__/depth-transfer.test.ts)
