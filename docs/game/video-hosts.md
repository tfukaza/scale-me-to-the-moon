# Video Site · Two ways to spend a CPU

## Desktop playtest

A playtest agent entered through Play campaign → Chapters → Senior → The launch archive. The first attempt hid the second host in the first machine’s controls. Receipts showed two servers, yet both routes lit the same machine. A second agent checked the new layout at 1024 × 650 and found that a wire from B to RabbitMQ was still rejected. Both issues are now covered by desktop tests. These are agent observations. Human feedback is still open.

## Try the two designs

Open [The launch archive](http://localhost:5173/campaign?chapter=video-site&goal=1). Run the starter, raise Site A by one step, then Undo. Place Node.js B on a different foundation. Its dark housing stays unleased until you connect it to Crews. Both hosts can build a package locally. Each CPU changes only its own service time.

| Design | Blueprint p95 | Package p95 | Builds ready | Per hour | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| A at 1× | 240 ms | 203 ms | 7 | $35.50 | Late blueprints |
| A at 2× | 105 ms | 63 ms | 8 | $43.64 | Pass |
| A and B at 1× | 134 ms | 62 ms | 7 | $47.57 | Pass |
| A at 1×, B at 2× | 77 ms | 40 ms | 7 | $55.57 | Over budget |

At this load a faster A wins on price and blueprint latency. A second host requires a gateway without the CDN and can keep serving through a site failure. Layout and fiber length have no effect on time or rent.

## Follow the surviving host

In [Two power cuts](http://localhost:5173/campaign?chapter=video-site&goal=5), place B, wire it to Crews and increase B to 2×. Rent the first replica and select Redis at A+B. The PostgreSQL control still groups primary, replica and cache policies. Only the Node.js sites have separate foundations.

- At 6,000 ms A goes dark. Follow B until A returns at 12,000 ms. B goes dark from 16,000 to 22,000 ms. An interrupted request can still fail after power returns.
- The installed application runs on both hosts. Fit FFmpeg on B to move both to inline work. Failures rise from 3% to 26%. Reconnect RabbitMQ from B. Both routes return, yielding 3% failures, 79 ms and 43 ms read latencies and $106.81/hr. Removing B leaves A’s downstream connections intact.
- Rewind across each boundary. Power and active work come from the recorded service visits. All accepted build deliveries and their acknowledgements follow the serving host. The journal samples the much larger read stream.

## Reproduce

Run `node tools/art/lunar/verify-local.mjs sites` with the game server running. The browser suite also cuts power, demolishes the spare, undoes each edit, reloads and checks 1× pause and resume. The [service comparison](../../app/src/lib/pallet/works/__tests__/video-hosts.test.ts) checks seeds 7143 and 4919, including both launch loads, renamed labels, absent B and a B-only interruption. The [save test](../../app/src/lib/pallet/works/__tests__/progress.test.ts) restores the original six positions and all ten decisions before assigning the new foundation.
