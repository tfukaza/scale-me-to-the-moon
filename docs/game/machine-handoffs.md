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

**The last nozzle.** The [drum](../../app/src/lib/pallet/works/mysql.ts) displays two row windows and keeps the buyer's tint through claims and refusals. A1 has two competing visits at 614 and 624 ms. The commits at 640 and 650 ms decide the outcome. The unmodified starter scored 3/8. The recording holds all three pickup checks constant, giving 5/8 for checking at read and 8/8 for checking at commit. A1's first hold expires at 1,800 ms. B7 stays independent and expires exactly at 2,040 ms. The accepted pickup releases A1 at 3,340 ms. Rewinding to 650 ms reproduced the same pixels.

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
