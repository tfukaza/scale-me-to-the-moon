# Who places a Pod?

[Watch the desktop recording](recordings/launch-stamps.mp4) or open **Campaign → Junior → Launch control → Two countdowns**. Set H2 to On demand in zone B and use Host placement, Follow load and a limit of four. Drag along the Node.js deck from four to two. Start the run.

The player sets a minimum. The controller can request more Pods as demand grows. The scheduler chooses hosts. Small ivory pins on the near edges mark the two base requests throughout the run. An amber exclamation mark means a Pod is waiting for space. A blue stamp means it has space and is starting. Green means ready.

| Time | Desired | Pending | Starting | Ready | What to look for |
| --- | ---: | ---: | ---: | ---: | --- |
| 5 s | 3 | 1 | 0 | 2 | H2 is booting. Its two empty slots cannot accept a Pod yet. |
| 8 s | 3 | 0 | 1 | 2 | The new Pod now occupies a slot on H2. |
| 11 s | 4 | 0 | 0 | 4 | Both hosts are full. Two of the green stamps have base pins. |
| 17 s | 2 | 0 | 0 | 3 | H2 still has both slots occupied. One Pod is draining. |

The 1280 × 800 recording uses 608 frames at 30 fps. It plays at 1× with deliberate pauses at those four instants, then uses Finish. The result is **97.23% on time** against a 96% target. In a separate live run, pausing held 5,998.61 ms for 320 ms of wall time. Resume advanced to 6,579.18 ms. Seeking backward restored the waiting stamp and the earlier rack.

## Two roofs, one request

In **H1 loses power**, choose Warm and Host. At 2.3 s, click either roof. Focus moves to the current stamp. The wheel still opens policy settings. Use H2's casing for rental terms and the side tap for power.

![Two Pods, one on each host](art/pod-pair.png)

Drag to four and hold. The preview remeasures the installation at the same instant. Both racks now have two occupied slots. Release outside the row or press Escape to cancel. Releasing on a stamp commits one change. Reopening the chapter restores it.

![Four Pods previewed on both racks](art/pod-preview.png)

At 6.1 s with H1 offline, previewing one base Pod showed zero ready and one starting on H2. At the end of a run the preview shows the next run at time zero, matching what release does.

## Desktop agent playtests

These are browser and simulator checks by agents. **Independent human feedback is still pending.** The first agent clicked H1’s roof, then H2, before finding Base Pods at Node.js. The same agent tried dragging upward in Assembly shift because of the old arrow. Both observations informed the controls. On repeat, both roofs reached the current stamp and “Drag across” worked. A second check found an unclickable wheel and then a generic icon sheet obscuring it. The final pass clicked the visible wheels on both boards and verified the clear hardware.

- Launch control 1 rose from 59.49% to 100% with the second Pod. Dragging back to one reproduced the miss. Undo and reload restored two.
- In goal 2, two copies with Pack and On demand gave 69.13%. Warm alone reached 92.21%. Host with Warm gave 100% at the same 3.88 credits.
- In goal 3, sharing power gave 30.67%. H2 on B gave 97.21%. Four base Pods gave 99.95% even with two pending during the outage.
- The six-goal playthrough used the timer at 4–16 s for goal 4, On demand in goal 5 and four base Pods with the timer at 1–26 s in goal 6. The last goal passed at 5.52 credits.
- Assembly shift retained its two controls. The first kit took 11,004 ms on the starter and 6,004 ms with five four-slot requests. Two fit, three waited. Goal 2 delivered 4/10 on that build and passed at ten one-slot requests. Goals 3 and 4 passed at two four-slot and five two-slot requests respectively.
- Checked desktop at 1440 × 900, 1376 × 808 and 1024 × 500, including DPR 1.25. At the shallow size the H2 tap worked without scrolling at both 1 and 1.25 DPR. Tab and Space changed the minimum after a roof click. The compact goal can cover the top of the crane there.

## The time a client sees

In **Control room**, the first header reaches Node.js at 4 ms. Its ID reaches the caller at 8 ms. The first dashboard call reaches Node.js at 12 ms, finishes CPU at 24 ms and reads SQL at 28–30 ms. Its response reaches Node.js at 34 ms and the client at **38 ms**. The request body arrives at 36 ms and waits for CPU. Registration runs once at 48–68 ms, then writes at 72–74 ms. All three early replies at 38, 50 and 62 ms are 404s. There were 36 unknown responses across the shift.

Issuing on enqueue and polling every 100 ms needed 153 reads against a limit of 150. At 250 ms there were 117 reads, no 404s, a 110 ms worst ID time and 212 ms worst visibility. The last two goals passed with 378 and 406 reads. SQL checkpoints reduced repeated checks from five to zero with 500 ms recovery. Enqueued and At finish keep their original acknowledgement milestones.

A gateway increased the ID and first 404 times from 8/38 to 16/54 ms. A read at 233 ms still returned “running” at 241 ms even though the result committed at 240 ms. The next reply said “completed” at 314 ms. A cutoff in transit counted the sent GET and no received 404. Full jumps and 1 ms steps agreed. Renaming the scenario, changing rank and reversing the goals preserved results at seeds 7143 and 9123. A tighter token cap changed the verdict alone.

## Where the deadline went

In **Mission relay → The last revision**, compare the dispatch at 6,220 ms across builds. Use zero TTL, weighted routing and a 40 ms circuit. With West, East and Editions at 2/2/3, East held #852 for 166.36 ms. Editions had only 14.27 ms left at admission. The inspector now puts the longest earlier Pod wait beside that remaining budget.

![Queue time and remaining budget on the refusal](art/relay-deadline.png)

The run delivered 2,344/5,400 on time at 10.19 credits. Increasing East alone to three gave 5,276/5,400 at 10.99 credits. The same dispatch, now #853, took 38.73 ms. Fourteen before-and-after measurements preserved the results. With overlapping 175 and 255 ms budgets, all eight sampled private refusals agreed with the actual call deadlines.

## Next experiment on shared H1

The [competing reader study](depot-revisions.md#competing-for-slots) remains outside the course. A fresh check reproduced both wins out of 25 builds. At 5 s the five-slot Assembler leaves slots 5–6 and 7–8 to two readers. The third reader needs two slots and only slot 9 is free. The Assembler’s own state has one ready and zero pending, yet the combined journal attributes the waiting reader to Assembler. At 3 s it also sends 157 timely reader replies to RabbitMQ.

Retain workload identity through placement, controller observations, dispatch and return. Keep the reader’s request visible next to the single vacancy. Check that the first refusal at 6,652.89 ms and the successful read queued for 176.21 ms reach their own crews. Keep the two wins at one four-slot or two two-slot Assemblers and the existing goal 4 win with five pending.
