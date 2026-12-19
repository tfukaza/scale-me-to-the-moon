# Launch screenings

*Senior · Can one render farm serve the projection crew and the audience?*

Open [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings). You run the projection crew’s render farm. Each of six launch film masters needs 4.5 seconds on an FFmpeg worker with a GPU. A second host serves rocket blueprints and exports take-home kits for visitors. How many workers can you keep ready without taking space from the readers? By closing time, you should be able to explain where the last kit waited and which films survived a power cut.

Work on the platform where the orders arrive. Press or drag across the stamps on the Kubernetes Job to request parallel workers. Each worker needs its own Pod. The key belongs to the Job. The hardware and purchase switches belong to the render host. Tap a machine’s name for larger controls. Select a carton on RabbitMQ or a worker on the host to follow its order. The projection crew can screen a film only after receiving the completed master. **Orders** beside the replay clock opens the selected order below the machines. On a narrow screen look for the boxes button. Press **Locate** to return to its machine at the same instant.

## Six film masters

All six orders reach RabbitMQ at 1 s. The render host reserves its three slots with a NoSchedule taint. What prevents the first Pod from starting? Try replacing the CPU with a GPU, then check the reason again. A matching toleration on the Job lets its Pods use the reserved host. They still need suitable hardware.

The cheaper Spot host disappears from 5 to 8 s. Try three workers. Film #4 is still in the queue at closing. Did it lose work or lose its turn? Compare **Before** and **Requeue** on the first interrupted film. Step through **Boot**, **Pod** and **Retry**. When can a replacement worker start, and how much must it redo? Can all six ship by 18 s for at most eight credits?

Tap a film in RabbitMQ or on a green printer to follow that order. The amber lamp marks the selected printer. Finishing a batch can empty all three sockets. Check the crew’s screen to see what arrived. Select an earlier delivery in **Orders** and press the screen to replay that master. With no delivered master selected, the screen replays the latest arrival.

[Earlier recording of the first four shifts](../recordings/launch-screenings.mp4) · [Review the machines](../art-service-review.md#the-interrupted-worker)

## Kits for the audience

Keep the six films. Visitors order kits at 1, 6, 11 and 16 s. Each export takes two seconds. The theater extends closing to 20 s and allows ten credits. Ship all ten packages, serve at least 99% of the blueprint requests on time and log at least 3,350 of the 3,400 replies.

The **Start worker** interval requests a fresh worker for one kit at a time. A worker can wait for an order. An order can also wait for a worker. **Always** keeps one worker on the app host between exports. Which other jobs could use its slot?

Compare attaching a logging sidecar to each reader with running a single agent on the app host. A sidecar shares its reader’s Pod and adds one slot to its footprint. Pause with one slot vacant. Can the next reader fit? Could an exporter use that slot?

<img src="../art/pod-spare-slot.webp" width="390" alt="At 3,334 ms the app host holds two Node.js Pods with sidecars. The selected amber socket explains why a third pair cannot start.">

## A pair of late orders

Tour groups now order at 2, 4, 14 and 16 s. The films, blueprint targets, lease limit and 20 s deadline stay the same. The last visitor still orders at 16 s. Why might that visitor wait longer?

Follow orders #9 and #10 on the app host. A scheduled worker leaves after a single kit. Its replacement needs a free slot and time to start. Compare a five-second schedule with a worker that stays. When does RabbitMQ hand off #10 in each run? Include the 4 ms crossing before the two seconds of work.

## A cheaper screening

The lease limit falls to seven credits. The interruption moves to 6–9 s. Check which masters have finished before the cut and which still await a worker. Revisit both hosts with the earlier deadlines still in force. Is the rental you rejected on opening night safe now?

## A missing second

At the next screening a visitor opens the Sky blueprint just before 9 s. The drawing arrives, but the crew cannot find the request in its log. The shared logging agent on the app host restarts at 9 s and needs one second to recover. During that gap readers can still hand out drawings. This farm keeps no spare copy of a missing log entry.

The projection crew can spend eight credits. Keep the same films, kits and Spot interruption. Log at least 3,350 replies while serving 99% of the 3,400 requests on time. At 200 requests per second, how many lines can disappear before anyone notices a slow drawing? Try protecting each reader separately and count the slots left for visitors and exports. Which part of the installation should get the extra credit?

Finish the shift. Open **Orders → Missing log · Read 1398**. Compare it with the previous visitor. Did the reply miss its deadline? Check the fifth slot on Node.js. Change the logging arrangement and replay the same request. If the log is fixed, check **First miss** for a visitor who paid the price. **Browse packages** lets you inspect the queue and return to that read at the same instant.

## Tutorial · Worker eligibility

In [Worker eligibility](http://localhost:5173/tutorial?lesson=kits/overnight-farm/1), can the projection crew screen all six films by 18 s for eight credits? Each film takes 4.5 s on a GPU. Switch the render host to GPU and check why the first Pod still waits. The Job’s key grants its Pods permission to use the reserved host.

Request two or three Pods. Follow film #1 through the 5 s Spot cut. RabbitMQ keeps the order, but the replacement worker starts the render from scratch. Change only the host to Owned and compare when film #6 arrives. With the starter app host, two workers finish the last film at 17,504 ms and three finish at 11,504 ms. Both runs cost 6.80 credits because the crew pays for the whole render host.

**Tutorial playtest.** In Chromium at 1366 × 768 with keyboard input and 390 × 844 with emulated touch, the guide moved to the host purchase switch after either Pod count. Spot shipped two films with two Pods and three with three Pods. At 4,999 ms, selecting render slot 2 showed film #2 with 505 ms left. Both Owned builds shipped six. Reload kept the stamps, purchase and lesson checkmark. On the phone, the replay controls sit below the machines. The boxes button beside the clock scrolls to them.

<a id="pod-deck-playtest"></a>

## Platform playtest

Repeated all five shifts at seed 7143 with the film screen, Job, host and export controls on the main platform. Checked 1366 × 768, 390 × 844, 320 × 568 and 568 × 320, including reduced motion. Entered from **Launch archive** goal six with six FFmpeg slots, carried the winning installations via **Next goal**, verified Undo and reload, and entered **Mission relay**. The 390 × 844 phone ran at DPR 2.625.

| Goal | Miss | Passing change |
| --- | --- | --- |
| Six film masters | GPU alone left the taint. With toleration, three parallel Pods on Spot finished 3/6 for 5.42 credits | Two or three parallel Pods on Owned finished 6/6 for 6.80 credits |
| Kits for the audience | The carry gave 8/10 and zero logs. Five app slots, a 5 s schedule and sidecars gave 10/10 but only 3,024 logs and 88.94% on time | A DaemonSet with those five slots gave 3,400 logs and 100% on time for the same 7.70 credits. Seven slots with sidecars also passed for 9.10 |
| A pair of late orders | The 5 s schedule left #10 due at 20,004 ms, four milliseconds after closing | A resident worker finished #10 at 18,008 ms for the same lease. Players already using Always passed unchanged |
| A cheaper screening | Five app slots, Always and a DaemonSet cost 7.70 with Owned. Spot with two render Pods finished 8/10 | A third Pod on Spot cleared all ten for the same 6.56 credits. Seven app slots on Spot cost 7.96 |
| A missing second | With five or seven slots, the DaemonSet recorded 3,200 replies despite 100% on time. Five slots with sidecars logged 3,024 replies and served 88.94% on time | Three render Pods on Spot, Always and seven app slots with sidecars shipped all ten packages, served 100% on time and logged all 3,400 replies for 7.96 credits |

**Master #1.** Three eligible Spot workers start at 1,004 ms. At 4,999 ms the first has 505 ms left. At 5,000 ms the host fails and RabbitMQ requeues the three unacknowledged orders. The host starts booting at 8 s, accepts Pods at 11 s and has ready workers at 12 s. The retry starts at 12,004 ms with all 4,500 ms to redo. It finishes at 16,504 ms. Master #4 is still queued at close. In the Owned run, picking #2 after the final batch and pressing the projector replayed its own 5,504 ms delivery. The film count rewound to three.

**Kit #10.** With a 5 s schedule, the fourth worker is due at 15 s. The sole export slot still holds #9, which finishes at 16,004 ms. The controller places the new Pod at 17 s. It becomes ready at 18 s. RabbitMQ transfers #10 from 18,000 to 18,004 ms. In the resident run the same order leaves at 16,004 ms and reaches the worker at 16,008 ms. The broker counted one kit moving at 16,006 ms and one working at 16,008 ms. Only completed packages count at close.

**Later outage.** In the final three-Pod Spot run, the first three films finish at 5,504 ms. The next three stay queued through the cut, start at 13,004 ms and finish at 17,504 ms. Moving only this cut back to 5–8 s in a simulation check reduced shipments from ten to seven at the same cost.

**Missing log.** The fifth goal was replayed from the first on desktop and entered directly at 390 × 844. Carry the DaemonSet forward and press **Watch read 1398**. Inspect the fifth Node.js slot to find the log agent starting. The request left at 8,985 ms. Processing ended at 9,000.36 ms, just after the collector stopped. The drawing reached the visitor four milliseconds later. Widening the host alone still lost 200 lines. A sidecar on each reader protected the logs. On five slots read 1398 took 198.45 ms. Read 267 was refused after 4 ms. On seven slots both took 19.36 ms, including 8 ms on the cable. Of the 648 installations tested, only the seven-slot sidecar build above met all four promises.

## Model and sources

The fifth decision is where a reply gets recorded. The existing application combines a one-second Pod restart with the same arrivals, logging placement, GPU interruption and 20 s close. Only the host agent is targeted. Sidecars still depend on the health of their own Pod. The puzzle uses immediate recording without buffering, so a reader checks its logger when it finishes processing. A successful response and a log entry are separate outcomes.

The [log aggregation interview](https://sanketn26.github.io/interview-prep/system-design-exercises/log-aggregation/) raises the question of what an application should do when logging fails. Real systems can retain local records or buffer telemetry. The [OpenTelemetry Collector resiliency guide](https://opentelemetry.io/docs/collector/resiliency/) describes queues and persistent storage for collector restarts.

The last kit tests a design question about [starting jobs close to their scheduled time](https://www.hellointerview.com/learn/system-design/problem-breakdowns/job-scheduler). The [scenario profiles](../../../app/src/lib/pallet/works/upper-boards.ts) change arrival times, outage and lease limit. The shared [controller](../../../app/src/lib/game/infrastructure/controller.ts) places Pods and the [runtime](../../../app/src/lib/game/infrastructure/runtime.ts) handles queue admission, dispatch and completion. Repeating 12 builds with renamed goals and settings preserved measurements. Raising the completion threshold alone preserved work and changed the passing grades.

The game uses one-second controller ticks, one concurrent exporter and compressed 5 s and 10 s schedules. Kubernetes [CronJobs](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/) use minute-based cron syntax and scheduling is approximate. The game’s key models a [toleration](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/). Its one-slot charges are puzzle assumptions for two [logging architectures](https://kubernetes.io/docs/concepts/cluster-administration/logging/). RabbitMQ can [requeue unacknowledged deliveries](https://www.rabbitmq.com/docs/confirms#automatic-requeueing) after connection loss. Here the render worker saves no checkpoint, so it restarts a returned film from the beginning.
