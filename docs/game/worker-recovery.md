# What happened at the Celery socket?

Watch [the fourth call](recordings/provider-stop.mp4). The three diamond sockets are working. The round Express socket holds a capsule while the provider is full. Its striped stop rises. Another job can use the press during this wait. With three calls allowed across both lines, buying a fourth slot can make support slower.

Watch [the same interruption three ways](recordings/worker-recovery.mp4). A red cross marks a lost job. The cyan hooks in the second and third runs show that RabbitMQ still owns the delivery. The hooks stay on the failed socket until the broker sends that ticket again. The next worker can be different. Both recordings use 1× playback with deliberate seeks and pauses, enlarged by a factor of two at 30 fps.

## The provider limit

Start from [the polling installation](local-handoffs.md#replay-the-comparison) in [Control room 3](http://localhost:5173/campaign?chapter=control-room&goal=3). The goal offers 15 requests in 18 simulated seconds. Keep 250 ms polling, Enqueued IDs, concurrent review checks, local fins and Redis.

| Change from previous row | Slowest support job | What happened |
| --- | ---: | --- |
| Carry goal 2 forward | 1,558 ms | Capsule #3 waited behind the checks |
| Give Express one slot and route capsules there | 874 ms | Fin #5 now misses the 650 ms target |
| Double Node.js CPU speed | 418 ms | All promises pass at $48/hr |
| Raise Main from two slots to three | 1,168 ms | Five refusals for Capsule #3 and 15 across the run at $53/hr |

The fourth slot improves the slowest review from 1,862 to 1,462 ms. All 15 jobs still finish for 6,600 tokens. The extra 750 ms for the capsule is five 150 ms backoffs. These retries leave the broker's delivery allowance intact. Inspect the failed save, then choose **Provider full** to see the actual first refusal. In this build Express receives it at 130 ms. The previous display sent a waiting capsule right through the die.

## A review interrupted

Restore Main to two slots. Carry that win into [Control room 4](http://localhost:5173/campaign?chapter=control-room&goal=4).

| RabbitMQ confirmation | Attempts | Checkpoints | Saved | Completed checks redone | Tokens |
| --- | ---: | --- | ---: | ---: | ---: |
| At pickup | 1 | RAM | 13/15 | 0 | 6,600 |
| After work | 1 | RAM | 13/15 | 0 | 6,600 |
| After work | 3 | RAM | 15/15 | 5 | 7,800 |
| After work | 3 | SQL | 15/15 | 0 | 6,800 |

The first design confirms the job before the worker fails. The second keeps it unconfirmed but exhausts its one attempt. Both leave two customers without results.

- At 656 ms, inspect Tank check #1 and toggle **Before crash** and **Held**. With RAM, two completed stamps disappear. SQL retains both. The interrupted tank check still costs one more paid start in either build.
- With RAM, Tool call #2 stops at 1,906 ms. Recovery starts 500 ms later with the three missing checks. The tool itself waits 1,300 ms for pickup at 3,206 ms and reaches the worker at 3,210 ms. Each redo now shows its own missing part. The five lost checks across the two crashes account for the extra 1,000 tokens.
- With SQL, the tool stops at 1,512 ms with all three inputs saved. RabbitMQ dispatches it at 2,012 ms. Worst review latency drops from 3,780 to 2,592 ms and status reads fall from 450 to 406.
- Another successful $48/hr arrangement uses **In order**, three Main slots and no Express slot. Route capsules to Main. Its slowest review takes 2,664 ms and it needs 422 reads. It still finishes for 6,800 tokens. This version also passed after reload.

## Evidence and limits

**First play of these goals by a returning agent.** A fresh browser session started at the landing page. The player tried adding a third Main slot. Four white sockets gave no clue that one job was blocked. The first useful refusal was about 35 rows into a long receipt list. An art review also found the falling carton duplicated a delivery already back at the broker. These observations led to the socket indicators, direct refusal comparison and separate redo counts.

**Follow-up agent checks.** In 128 runs with seeds 7143 and 8951, 147,064 observed trips matched the shared traffic record. A submission crosses once even when it creates three checks. A worker's SQL write can arrive before another write frees the database. Each pulse uses its recorded crossing and each stamp keeps its actual commit. The application adapter samples the shared journal before it recycles entries. No workload, service cost or target changed.

A separate sweep covered 192 builds, 236 refusals and 192 interruptions. No refused job took the die. All 30 interruptions behind another job signalled their own socket. All 48 retained deliveries released their hooks at actual dispatch. Five serial RAM variants had two failures outstanding on the same socket. They share one indicator, with both incidents selectable separately. Checked renaming, goal order, seeds and isolated grading changes. See the [worker trace](../../app/src/lib/pallet/works/worker-trace.ts), [application observations](../../app/src/lib/pallet/works/staff-ai-agents.ts) and [traffic matching](../../app/src/lib/pallet/works/staff-ai-trace.ts).

**Desktop verification.** Replayed on 1376 × 808 at 1.25 device scale. Pausing, resizing to 1024 × 620, rewinding and returning reproduced the floor pixels at 220 ms in goal 3 and 843 ms in goal 4. Checked live resume, reduced motion, keyboard changes, both SQL approaches and reload. The first catch retracts as an outgoing basket enters its space. Reversing the art bake preserved all original painted pixels. Type checks, 18 focused tests and the production build passed.

**Independent human feedback remains open.** Ask a player which job used a broker attempt, which one waited for a provider and which saved checks survived. Keep those answers separate from the agent observations.
