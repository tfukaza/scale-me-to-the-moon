# Two crews on one host

This desktop prototype is separate from the course. It combines the [existing ten-slot experiment](depot-revisions.md#competing-for-slots) with Launch control's blueprint service.

- The shared infrastructure engine already owns the clock, admission, worker speed, Pod placement, host capacity and billing.
- The cluster application has to attribute each reservation and response to its workload. Preserve the pending Pod's size and available slots in the measured placement. A read uses its crew's route. An assembled package still leaves RabbitMQ for the worker.
- The scenario supplies a ten-slot H1, the two installations, the crew order and arrivals, two worker controls and three deadlines. It leaves the existing four Assembly shift goals and their progress intact.
- The rendering layer uses those observations to show the two-slot request beside one available slot. It cannot reserve space, add travel time or affect the result.

## A race for the final slot

Open [The shared rack](http://localhost:5173/preview/shared-h1) on the desktop dev server or [watch the 12-second comparison](recordings/shared-h1.mp4). The lab saves separately. Set the Assembler to one Pod and drag the H1 handle to five slots. The first kit must ship by 8.1 s, both by 12 s, and at least 99% of Sky blueprints must return within 200 ms.

At 1 s RabbitMQ has two kits. The crews start at 2 s. At 5 s, two ready readers occupy slots 5–8. The amber two-slot outline points to slot 9. The **reader** is pending. The Assembler has all the space it requested. Move the handle to four without changing the Pod count. The same request now fits. Its stamp turns blue during startup, then green when ready.

| Assembler Pods × slots each | First kit | Second kit | Timely reads out of 3,170 |
| --- | ---: | ---: | ---: |
| 1 × 5 | 5,477 ms | 9,954 ms | 2,743 |
| 1 × 4 | 6,004 ms | 11,008 ms | 3,170 |
| 2 × 2 | 8,076 ms | 8,076 ms | 3,170 |
| 5 × 2 | 8,076 ms | 8,076 ms | 0 |

Both winners cost 6.2 credits. One finishes the first kit sooner. The other finishes the pair sooner. A fast kit leaves its Pod installed and the slots stay reserved. Blindly filling the host can prevent the first reader from ever starting.

## Check the count on the intake

The first refused Sky read leaves at 6,648.89 ms and reaches H1 at 6,652.89 ms. There is no return flight. The read sent at 6,653.33 ms waits 176.21 ms, uses 11.36 ms of CPU and crosses two 4 ms public hops. Its measured round trip is 195.58 ms before rounding the individual intervals. Compare send times across configurations because the engine also issues IDs when it creates Pods.

The first recording showed only one loss at 6,720 ms. The journal had sampled one refusal. The rack now counts every admission and excludes duplicates from the detailed journeys. Rewind to 6,652 ms for zero refusals, 6,653 ms for one, 6,720 ms for eight and 7 s for 34. Of 3,170 arrivals, 1,821 waited and 427 were refused. The three visible pallets show pressure. They cap the drawn pile without limiting the actual queue.

## Desktop verification

- Tried all 25 builds with seeds 7143 and 9123. Exactly two builds pass. Checked the refusal count against the traffic used by playback in all 50 runs. Reordering workloads, renaming labels and changing the grading threshold left the measured behavior intact.
- Replayed Assembly shift goal 4 with ten two-slot requests. It still passes with five pending. Checked Launch control receipts separately. No campaign progression was added.
- The recording is 1280 × 800, 360 frames at 30 fps, with deliberate seeks and Finish. Live 1× playback resumed at 4,900 ms and paused at 5,009.46 ms. Rewinding restored the shortage. Previewing four slots, applying the change and reloading preserved the appropriate placements. Also checked 1376 × 808 and 1024 × 620 at 1.25 device scale.
- **Agent observations** included a hidden first kit, ambiguous slot ownership, a stray carton for an unscheduled Pod and a clipped label. The floor now distinguishes the two controls, shows the kit first and reserves the intake for customer traffic. The loss count sits beside the isolated vacancy.
- **Independent human feedback** is pending. Ask a player which service owns the amber outline and why finishing the first kit sooner can reduce the number of replies.

The desktop build completed, the type check was clean and all 14 focused engine and rendering checks passed. The comparison above is a separate playtest. No test cases or campaign saves were added.

## From the stack to the right blade

[Watch the rack at 1×](recordings/rack-return.mp4). The 12-second, 360-frame recording uses a 2× nearest-neighbor crop. It opens on a direct read, jumps to the first refusal at 3.43 s, pauses on the lifted copy at 5.47 s and rewinds to the 5 s placement at 7.7 s. The last edit makes room for the third reader. The earlier recording above preserves the first experiment.

In the original replay, a stationary empty carriage covered the first busy fan in drawing order. In the five-slot starter that was mount 7. The Sky order sent at 6,653.33 ms actually ran on **mount 5**. A second call started on the same Pod at 6,838.24 ms, before this one finished. A third reader request waited for space while the two installed readers handled the burst.

| Clock | Physical evidence |
| --- | --- |
| 6,833.54 ms | The next pallet is at the top of the left intake. The second kit occupies the rear well. |
| 6,833.55 ms | The reader on mounts 5–6 takes that pallet. Its head sits 12 pixels right and 21 down from the plate center. The reader on 7–8 keeps working. |
| 6,840 ms | The same pallet holds its copy. The ram passes behind the parked trays and the near jaw covers the moving load. |
| 6,844.91 ms | The load clears the right rollers. The measured return reaches the crew at 6,848.91 ms. |

The cluster observer pairs each admission with the engine’s corresponding Pod reservation before sampling receipts. A simultaneous pair can have identical start and end times on different Pods. The rack follows the recorded owner through placement changes. The shared player gives an opening read, the first queued read and the first queued success after refusal room to move. Each 11.36 ms example now plays for 36 frames at 1×. Other traffic still drives each fan, the queue and the loss count. The run still lasts 24 seconds on screen.

### Verification and remaining questions

- **Agent playtests** found the idle carriage, the ram crossing trays and the loss badge clipping a carton. Rechecked the top edge at 2,454.39 ms in Launch control on 1440 × 900 and 1024 × 620 desktops. The label obscured eight pixels before the correction and zero afterward. Holding the clock and seeking away and back across a resize gave matching foreground pixels on both rack shapes at DPR 1.25. A live pause held 6,840.17 ms and resumed past delivery.
- **Engine comparisons** covered all 25 builds twice, with 96,426 accepted services, 24,034 refusals and 80 featured transfers. Only the two previous designs passed. A separate synthetic run matched 1,584 pairs with identical times. A power cut at 3 s left 99 distinct waits for 100 arrivals, including just one wait for the read sent at 2,870 ms and no invented return. The current 15 engine and rendering checks passed, the type check was clean and production built.
- **Campaign and Tutorial**. One Pod in Launch control delivered 59.49% on time and two delivered 100% at equal cost. Launch archive moved from 240 to 105 ms at p95 by doubling Site A. Tutorial 20 delivered one timely lookup on one floor, zero after increasing CPU to 3×, then four on three 1× floors. In Control room, a local Celery module, concurrent checks and a second main slot cut 9,000 tokens to 6,600. This partial design still missed the 4,800 limit. The [earlier run with Redis](relay-playtest.md#control-room) gives the comparison.
- **Independent human feedback** remains open. See whether a new player can distinguish one waiting Pod, three visible pallet samples and an increasing number of rejected reads without opening a receipt.
