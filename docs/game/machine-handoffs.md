# Following a parcel through a machine

A player should be able to follow the object through a machine with the inspector closed. A waiting box stays at the same contact until admission. A refused box never takes that place. A log, a store and a processor each have a different reason to keep a copy.

These are agent playtests of the v0.3 desktop workshop. They include Chromium at 1360 × 810 and 1440 × 900 at DPR 1.25 and a narrower desktop at 1024 × 650 at DPR 1.5. We compared the floor with recorded events and reviewed the 1× footage. Source inspection covered the painters selected by the 116 campaign starters and 27 extra shifts. It does not establish readability in every layout. Independent human feedback is still open.

## Watch the three desktop recordings

All cuts run at 1× and 30 fps. The table uses **seconds into the movie**. The measurements below use **simulated milliseconds**.

| Recording | Start | Follow |
| --- | --- | --- |
| [Node.js, Blender, FFmpeg and S3](recordings/integrated-handoffs.mp4) | 0 s | The red render moves through the host. A purple read stops at the raised bar while three later arrivals break apart. When the bar opens, that same pallet feeds in and a filled tray leaves on the right. |
| | 3 s | A dedicated Blender accepts the carton in the left well, closes its collar, then lowers it on the opposite side. |
| | 11 s | FFmpeg A takes an upload through its film press. |
| | 19 s | Two private writes reach S3 together. The jaws close over two different cartons. Both remain in the store. |
| [Twenty trays and a readback](recordings/waiting-chambers.mp4) | 0 s | Four CPUs work in parallel on one host. Each inlet retains four more slips. Watch the first pair of copies reach the ground floor while the CPUs are free. |
| | 6 s | Morning edition returns a thin receipt for the write, then a full carton for a read. The return guides show what is being transmitted during the measured fiber hop. |
| [Two claim rules and two reader positions](recordings/holds-and-edits.mp4) | 0 s | With the availability check at read time, the violet buyer replaces the red hold in the right window. |
| | 4 s | Checking at commit makes the competing ticket recoil. The original red holder stays in the jaws. The left window has its own row. |
| | 8 s | A paused Kafka reader restarts at End. A red cross remains on the capstan because it skipped the edit. |
| | 11 s | Bookmark lifts a copy for the index. Both runs leave the original on the roll because reading a log advances a position without deleting the entry. |

## What worked on the local Node.js deck

Open **Render farm → Goal 2 → Preview rush** with one floor, 1× CPU and Blender on the deck. Times below are simulation times.

| Time | What to look for |
| --- | --- |
| 0–50 ms | A red package rises on the left, moves up the diagonal rollers and reaches the Blender arm. The accept and render phases share the same package. |
| 50–510 ms | A purple empty pallet stops at the left brake. The working load remains distinguishable at the inner jaw. The losses at 250, 300 and 500 ms accumulate beside the inlet without displacing the parked pallet. |
| 510–530 ms | The red package has left through the right gallery. The waiting pallet enters from its parked position. A filled pallet returns on the other side. |

The new galleries give the machine a recognizable direction of travel. The center occlusion is short after the change to hold the load at the jaw. Keep both openings inside the casing. The Blender arm covers the inner few pixels, so the seal is a better cue than the roller texture. The input and output of a render still look very similar. A result seal driven by an observed completion would help distinguish processing from forwarding. Preserve the original key and leave a failed lookup empty.

Pause during the rightward transfer. The floor stayed pixel-identical during a 500 ms pause and moved on resume. Finish with one floor for **1/4** timely lookups. Increase Floors twice, leaving speed alone, for **4/4**. The lower spindle faces sit under the next plate, but both side galleries remain visible. The stop belongs to the CPU reserved for pickup. At DPR 1.25 all 14 violet ticket pixels held their position through the losses, at the first instant of pickup and after rewind. The short 20 ms lookup has 600 ms of screen time. This leaves its deadline and measured cost unchanged.

Relevant code is in [local-flow.ts](../../app/src/lib/pallet/works/local-flow.ts), [local-machine.ts](../../app/src/lib/pallet/works/local-machine.ts) and [host-work.ts](../../app/src/lib/pallet/works/host-work.ts).

## What changed after the first review

**Catalog and Morning edition.** A preset CPU used to run an unrelated crank above a separate waiting tray. The shared [processor bank](../../app/src/lib/pallet/works/cores.ts) now serves preset and adjustable hosts with one, two or four slots. The same housing handles read and write traffic. Each machine has its own inlet and pulls the bottom tray free when service begins. A joined chamber keeps space for an incoming transfer. The ground floor shows up to two concurrent replies. Older decisions about the CPU budget and floor count still determine service.

In Catalog 2 at 4 ms, four arrivals run and sixteen wait. At 9 ms, twelve still wait. The last four enter at 24 ms. At 49–53 ms, two filled copies cross the return guides with all four CPUs idle. Bypass delivered 18/20 on time. One open connection delivered 10/20. Four connections and two disk lanes delivered 20/20 with the final reply at 341 ms. On Morning edition 1 the starter and a replication-only link both scored 4/7. A client query fiber to the replica lifted that to 7/7. A separate agent checked the controls at both desktop widths and flagged an extra printed slip during return. The printer now stays closed when the actual receipt is visible on the guides.

**The last nozzle.** The [drum](../../app/src/lib/pallet/works/mysql.ts) uses two roller lifts and separate outside guides. Each carton keeps its buyer’s tint. A1 has competing visits at 614 and 624 ms. At 650 ms an application-read check allows the second hold to take the place of the first. A check at commit keeps the first carton seated and sends the second ticket back down the guide. The starter scored 3/8. With all three pickup checks, checking at read scores 5/8 and checking at commit scores 8/8. A1’s first hold expires at 1,800 ms. B7 stays independent and expires at 2,040 ms. The accepted pickup releases A1 at 3,340 ms. [Live row-lift replay](recordings/mysql-row-lifts.mp4)

**Access revoked.** A wait-only log previously fell back to a broker drawing. The [log](../../app/src/lib/pallet/works/log-trace.ts) now follows a typed append, pickup or skip on the observed edit. At 2,004 ms the receipt seats and the stop closes. At 2,400 ms the reader can take a copy. The index applies v2 at 2,404 ms only on the resumed path. End gave 10/12 with two stale reads. Bookmark gave 12/12. Both runs were paused during the wait and replayed across 2,399, 2,400 and 2,404 ms.

**Dedicated workers and S3.** The open 2×2 task bed exposes one full carton. Concurrent slots have their own cassette indicators, so simultaneous work does not replace the item in the press. In Premiere 2 the private uploads arrive at 4,004 ms. Removing one cable leaves one of the two objects local. Removing both gives 0/2 stored. Two slots on the same connected encoder also store 2/2. The two drum windows show the latest committed objects, independent of how many cables carry them. The combined FFmpeg and S3 archive on Video Site keeps its own drawer.

## Remaining desktop observations

| Priority and scene | Visible now | Next physical change and check |
| --- | --- | --- |
| 1 · The public parts desk | The green NGINX rocker moves on the first request. Fiber flashes at the sides, but it is difficult to tell a forward from a refusal inside the housing. | Expose a pivoting gate in the center of the N. Let a passing slip reach the actual outgoing jack. Turn a refused slip back toward the customer. Run the bypass cable and verify that requests on it never touch the gate. |
| 2 · Day four | A waiting box briefly sits beside the Rentals cable. The box disappears when capacity arrives. Billing types on a terminal without exposing the new charge. | Recess a waiting berth in the rental pad beside the jack. Open the slot when capacity becomes available. Stamp the daily charge into a short visible ledger in the terminal casing. One simulated day lasts 250 ms at 1×, so retain the last stamp instead of trying to animate a full conveyor cycle. |

The [search observations](../../app/src/lib/pallet/works/staff-ai-requests.ts), [hold outcomes](../../app/src/lib/pallet/works/kit-stamps-stock.ts) and [gateway events](../../app/src/lib/pallet/works/kit-stamps-orders.ts) are the places to trace those decisions. A recorded wait is an interval. A write or reply with only a timestamp is a notification. A short visual acknowledgement must never count as additional service.

## Remaining inventory from the source

The [floor painter](../../app/src/lib/pallet/works/floor.ts) chooses specialized machinery before falling back to a six-column animation sheet. A sheet can express idle, work or alarm without knowing which object arrived. Check the selected painter before replacing any sprite.

| Family | Scope and recommendation |
| --- | --- |
| Other generic sheets | The regular Night counter uses NGINX. Its extra module board already has a physical router. Rentals and Billing occur across eight chapters. Depot in Buy or rent and H2 without a mounted pod rack use the server shell. Give capacity changes a visible latch and a retained occupied state. Exports in Overnight farm uses the terminal as a cron source. Show a scheduled ticket emerging only when a job is issued. |
| Kubernetes hosts | [Pod racks](../../app/src/lib/pallet/works/pod-rack.ts) already track placement, failure and busy slots over the server shell. The waiting pile beside a rack has no route to the selected pod. Add a feeder inside the twist locks. Follow a measured slot where available. Keep one representative load for aggregate busy intervals that lack request identity. |
| Worker and store aliases | The generic worker pass also represents GPUs and the WAN on some boards. A Celery press implies completion where WAN traffic should cross a boundary. Give a GPU a batch cradle and a WAN link paired transmitting and receiving jacks. The generic vault represents several stores and ledgers. Avoid implying durable database writes for telemetry or accounting samples. |
| Machines to retain | The modular Node.js beds, RabbitMQ lanes, PostgreSQL carriage, Redis and CDN copy arms already have dedicated cargo paths. Kafka uses a retained log in both indexing exercises and Access revoked. S3 now has a dedicated [drum](../../app/src/lib/pallet/works/bucket.ts), and standalone Blender and FFmpeg have [task beds](../../app/src/lib/pallet/works/task-machine.ts). Keep these separate from the combined FFmpeg and S3 window on Video Site. |

For each migration, sample a single load, a blocked neighbor and a return at 30 fps. Check both sides of the exact handoff, then pause, rewind and repeat. The rear bed belongs behind the load and the near jaw belongs in front. A stopped parcel stays at its own contact until the measured release. Keep fibers outside the housing independent of travel time. Compare the same seeded failure and win before and after replacing the art.

## Follow the same item

[Cargo register](http://localhost:5173/preview/cargo) · [Wooden pallets in motion](recordings/wooden-pallets.mp4) · [Native painters](../../app/src/lib/pallet/cargo-index.ts)

![Wooden pallet, cardboard carton and finished media at three times native size](art/workshop-cargo.png)

A weathered wooden pallet carries an order. On a read it arrives empty. A hit adds a copy and leaves the original in the warehouse. A write arrives loaded and departs empty. The outer runner identifies the operation. Tape and seal identify the record finish. The three finishes repeat, so a color match alone cannot prove two keys are equal. The raised tab marks a later revision.

A sealed record uses a cardboard carton. A produced clip keeps the same carton and gains a contact print on its lid. Waiting, forwarding and copying never stamp a new film strip. Loose parts stay visible when their identities matter to the puzzle. A row key represents a reference. A claim check lets the caller follow an outstanding job.

The register draws 100 examples in 20 families from nine game sheets. The desktop review checked containment across 213 poses and the strong and faint edges on 167 cargo and fitting poses. Ghost slots, an empty record clip and stationary machine fittings have no loose item to outline. The dark edge fades over two native pixels. It is baked into the item and moves behind jaws and rims. Only opaque paint counts toward a machine's clearance. The assembler shoe was raised two model units at full compression to keep the new carton readable.

## Desktop follow-up to the machine review

The inference measurements below predate the token delivery change. [Flight computer](scripts/llm-serving.md#follow-a-reply) now times receipt at the crew. The [new replay](recordings/flight-stream.mp4) shows the first shift’s chat p95 falling from 2,103 to 765 ms.

| Position | Consequence visible on the floor |
| --- | --- |
| [The public parts desk](recordings/public-gate.mp4) | NGINX passes or refuses a slip. A bypass leaves the gate still. The desk improved from 2 to 3 to 4 correct deliveries as the policy and bypass were changed. Two counters stayed at 4/8 with the second destination unplugged, then delivered 8/8. |
| [LLM serving](recordings/gpu-sockets.mp4) | A request owns its actual socket until generation ends. The first token on the second socket appeared at 437 ms, with the socket held through 605 ms. A replacement arrived at 609 ms. Adding a slot moved first-token p95 from 2,087 to 754 ms against 800 ms. |
| Fetch the edition | WAN contacts distinguish transmitting, receiving and a cut. A 120 ms link delivered 81.48% on time. A 40 ms link delivered 97.68%. At 10,000 ms a cut opens the contacts. A late reply on an intact link leaves them closed. |
| Access revoked | PostgreSQL starts with row 2 v1. Its external edit crosses to Kafka at 2,002 ms. The reader can resume toward Elasticsearch at 2,402 ms. End yielded 10/12, Bookmark 12/12. The stream connection enables both legs. The original log entry remains in its pocket. |
| Day four and Depot | Four missing hosts blocked the pending request. The daily charge rose from 16 to 48 credits. Four extra hosts requested seven hours early moved delivery from 94.7% to 100%. Depot kept its ticket until day 15. A six-hour boot occupies only 62.5 ms of playback. The retained indicators carry that evidence across frames. |
| Overnight farm | A five-second schedule, five app slots and DaemonSet brought exports from 8/10 to 10/10. The terminal prints on issue. The OTel telescope follows logged replies. It no longer resembles PostgreSQL. A separate cron trial ran source A four times with B idle. |
| Ten launches | One ten-unit pod completed 3/10 and ten one-unit pods completed 10/10. The rack shows a representative physical job and each busy slot. Anonymous occupancy does not acquire a made-up key. |
| Four judges | The fourth and fifth losses expelled the original intake pallet or carton. A compact wooden skid shares its geometry with the larger pallet. The runners are part of the collator. |
| Video Site and Premiere | The combined archive kept the finish of upload 265 through the drawer. The S3-only drum seats the item throughout the measured write. Premiere accepted two outputs through one cable from a two-slot encoder. |

These were agent and scripted desktop checks. The dark seal mount blended into space in an early review and was changed to a wood backing. A tall waiting stack can still obscure part of the operation strip. Check whether new players confuse the revision tab with a warning. Human feedback has not been collected on this pass.
