# Learning when to move work

This was a coding agent’s desktop playtest in a fresh Chromium profile at 1360 × 810 and DPR 1.25. I knew the mechanics from the design discussion. I tried the controls before opening the tutorial source. Human first impressions remain untested.

## First attempt

I entered through **Play Tutorial → Lessons → Read replicas**. Cutting Node.js → Replica before the first run changed the shelf to **Copy only**. Picking Fiber told me to put it away. I reconnected the two machines, watched the first few requests at 1×, paused, resumed and used Finish. Rae saw v1 when she needed v2. Sending With receipt to Primary recovered 7/8 to 8/8.

In Campaign, the Node.js CPU lab opened Three CPUs. I used the direct link to reach [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1). At 457.6 ms the inlet showed **2 lost**. After trying a faster CPU and then three floors, I reset the build, placed Blender and wired two rented slots to RabbitMQ. The two slots stayed idle. The failure still pointed to a full Node.js intake. Opening Node.js, selecting Blender − and clicking its seat freed the host and passed the same workload.

## What the new lesson teaches

[Lesson 20, Local or dedicated](http://localhost:5173/tutorial?lesson=kits/render-farm/2/extra), uses the [existing extra shift](../../app/src/lib/pallet/works/local-labs.ts) and its scoring. The [guide](../../app/src/lib/pallet/works/tutorial.ts) first lets a player see a busy host. A speed upgrade makes each preview faster. At 3× the first lookup still waits 120 ms before its 6.67 ms of work, already past the 80 ms deadline. Adding floors instead opens parallel lanes. Both safe designs below earn credit.

Each row starts at zero with seed 7143 and runs for 2,640 simulated milliseconds. Four previews arrive 250 ms apart and have 1,060 ms each. Each lookup arrives 50 ms after a preview. The measurements come from the same lesson and Campaign operation, with no warmup.

| Installation | Lookups in 80 ms | Previews on time | Rent per hour |
| --- | ---: | ---: | ---: |
| One 1× floor with Blender | 1 | 2 | $8 |
| One 3× floor with Blender | 0 | 4 | $24 |
| Three 1× floors with Blender | 4 | 4 | $24 |
| One 1× floor with Blender and two subscribed slots | 1 | 2 | $20 |
| Tool removed, one subscribed slot | 4 | 3 | $14 |
| Tool removed, two subscribed slots | 4 | 4 | $20 |

If a player chooses a separate worker, the cue follows the tray, seat, foundation, capacity controls and both fiber ends. A worker built early leaves the cue on the mounted tool. A single worker gets a trial before the second slot is suggested. The replica lesson now guides either disconnected cable immediately, including when a player starts at the opposite end.

## Retest

The [desktop journey](../../tools/art/lunar/verify-tutorial.mjs) followed the actual highlighted controls through all 20 lessons. It covered the cut before the first run in lesson 8, keyboard pickup on the physical seat, a failed 3× CPU, one late preview, a two-slot win and unchanged Campaign progress. At 1024 × 640 and DPR 1.25 I also cleared the three-floor alternative, paused and resumed at 1×, and reloaded after keyboard removal of Blender. The cue resumed at the missing worker. The original 19 lesson keys and their order are unchanged.
