# One ticket, two turns on the CPU

Watch the cyan seal in [Three checks and a dispute](recordings/control-room.mp4). The first fin backs out of the little green press to let the server register a second request. The amber stop holds it until the CPU is free. The red fin later gets two consecutive turns. Its ticket stays under the die across the boundary.

In [A working tracking ID](recordings/local-stack.mp4), status checks compete for the same server. The first fin returns to an occupied stop. Watch the older red tray ride up, then leave from the top. The two jobs exchange positions on the next interruption. Both clips are 1× desktop playback at 30 fps with a deliberate pause and resume. The crop is enlarged by a factor of two with whole pixels.

## Replay the comparison

1. Open [Control room, goal 1](http://localhost:5173/campaign?chapter=control-room&goal=1). The starting installation spends 9,000 tokens.
2. Raise Celery to two Main slots. In Node.js set Run checks to Together. Fit Celery on the green socket. Finish delivers all 12 outcomes for 6,600 tokens. Placing an unwired Redis leaves the result unchanged.
3. Use Fiber from the dedicated Celery to Redis. The total falls to 4,800 tokens at $35/hr. The longest support request takes 790 ms and the longest review takes 1,472 ms. Cut this connection and use Undo to compare the two reports.
4. Expand Review run or Why it worked. The nine review checks cost 400 tokens each without shared context and 200 each with Redis. That accounts for the entire 1,800-token difference. Fin #3 costs 100 tokens per local batch in both runs.
5. Carry the installation into [goal 2](http://localhost:5173/campaign?chapter=control-room&goal=2). Waiting until completion to issue an ID takes up to 1,472 ms against 155 allowed. Set Check ID to 250 ms and Issue ID to Enqueued. The slowest ID takes 110 ms. All 12 outcomes pass with 117 status reads. Receipt, saved result and client observation occur at different times.

| Observation | Simulated time | Floor at 1× |
| --- | --- | --- |
| Goal 1, Fin #3 | 126–206, 206–226, 226–306 ms | 1 s on the die, 750 ms held, 1 s back on the die |
| Goal 1, Fin #4 | 306–386 and 386–466 ms | Two turns with no extra delivery between them |
| Goal 2, two trays at the stop | 280–316 ms | 650 ms for the first double hold |

A completed ID at 312 ms previously launched a fictitious return four milliseconds before it existed. Only an observed departure can animate this trip. First byte still has a measured return. A local queue stop now carries the order into the inspector.

## Which floor owns the film?

In [Local or dedicated](http://localhost:5173/tutorial?lesson=kits/render-farm/2/extra), a single floor cleared one lookup on time. A 3× CPU cleared zero. Three 1× floors cleared all four. Films #1, #3, #5 and #7 travel on the bottom, top, middle and bottom outlets respectively. At 939 ms two different films are visible. The middle one leaves by 1,010 ms and the lower by 1,260 ms. No finished reel jumps to an idle floor. A response must match the pad, CPU, key and reservation end to supply a reel.

The local press atlas contains moving hardware and a foreground mask for each occupied pose. A separate keyed slip rides through the press. The roller wells use the deck's half-tile axes. The two visible positions at each brake are a rendering limit. They do not set intake capacity. Later short waits can still fit between frames. Seeking to a recorded stop shows the exact state.

## Verification

- **First-time agent playtest.** A reviewer found the 6,600 and 4,800 designs by playing the desktop board. The original summary hid what Redis saved. The compact comparison above now appears in the optional report.
- **Follow-up agent reviews.** Art inspection caught a duplicate carton in the miniature die and a film appearing on a different floor. A timing review found a second waiting tray hidden during polling. Across 384 Control room configurations the reviewer checked 2,304 batch pairs, 900 double holds and 276 simultaneous exchanges. A separate pass over 108 lesson and 324 practice configurations matched 402 local film outputs. The final pace change lengthens the first double hold only.
- **Desktop replay.** Paused at the brake, rewound, resized from 1376 × 808 to 1024 × 620 and back at 1.25 device scale. The floor pixels matched at 211 ms in goal 1, 283 ms in goal 2 and 939 ms in the lesson. Checked live pause and resume, Fiber removal, Undo, reload and goal carry. The 97 unrelated atlas frames retained identical anchors and pixels. The reversed depth bake, type checks, 17 focused tests and production build passed.
- **Independent human feedback** remains open. Ask which order waited and why the token bill fell. Count those answers separately from agent runs.
