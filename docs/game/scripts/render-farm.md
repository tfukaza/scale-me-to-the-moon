# Shared render farm

*Junior*

Paper Kite Studio’s artists share one render farm. Artists wait for previews while long renders occupy the workers. Decide when to reserve workers for previews and when idle workers can help.

A preview waits behind a full render. What happens to a borrowed slot when the next preview arrives?

## Goal 1 · One more change to the lighting

You run the computers that make the images for Paper Kite Studio’s animated films. An artist adjusts the sunrise in a shot and asks for a quick preview before touching the next scene.

Turning a scene into an image is called **rendering**. A preview takes half a second here. A full-quality image for the director takes six.

The studio shares three machines running Blender, its **render farm**. Node.js sends every job to one RabbitMQ queue. A free worker takes the next job and saves the result in Amazon S3.

Today four final renders arrive before the first preview. A worker finishes whatever it starts. That’s **non-preemptive scheduling**. How long will the artist have to wait?

Return at least **95%** of previews within **1.5 s** so artists can keep editing. Have all four finals ready for the director at **20 s**.

The studio can spend up to **$35/hr**, including workers that sit idle.

| Workers at 0 s | Preview starts | Artist waits |
| --- | --- | --- |
| All three start finals | 6 s | 4.5 s including rendering |
| One reserved for previews | 2 s | 0.5 s if idle |

What happens to the last final if one worker is reserved? Check its completion time alongside **Preview p95**, the wait by which 95% of previews finish.

The shared queue keeps every worker busy when jobs are waiting. A separate preview queue lets you reserve one worker for artists.

- Finals cannot block previews. A burst of previews can still cause a queue.

- The preview worker idles whenever nobody is previewing.
- Finals have one node fewer, so they finish later.

## Goal 2 · The whole team checks the sunrise

Paper Kite’s artists now compare their shots together to make sure the lighting matches. From **14 s to 17 s**, they add four previews each second to the usual one. That’s five previews per second.

You start with one worker reserved for previews. The other two can finish four finals around 12 s. Could they help with the rush?

Keep 95% of previews within 1.5 s, all four finals ready by 20 s and the lease within $35/hr.

| Workers processing previews | Capacity | Compared with demand |
| --- | --- | --- |
| 1 | 2/s | 3/s short |
| 2 | 4/s | 1/s short |
| 3 | 6/s | 1/s spare |

Each preview takes half a second. How many idle final workers would have to help to keep up for all three seconds?

Connect two queues to one node. Its **Preferred queue** setting decides where it looks first.

A worker finishes its current job before checking the preferred queue again.

Preferred queue set to Final queue · pseudocode

```
when a slot opens:
  if finals waiting: take final
  else if previews waiting: take preview
```

If a final arrives just after the worker picks a preview, how long must the final wait?

## Goal 3 · The review moves up

Paper Kite’s artists need time to fix the lighting before the director arrives. They move their group check from 14 s to **6 s**. They still need five previews per second for three seconds.

One worker handles previews. Two others can help once the final queue empties. At 6 s the first pair of finals is just finishing and another pair is waiting.

| Preview burst | Final jobs | Preview capacity |
| --- | --- | --- |
| 14–17 s | Finished | 6/s with help |
| 6–9 s | Running | 2 previews/s |

A short backlog can still meet the latency target. Compare the cost of dedicated capacity with the number of previews that miss 1.5 s.

Giving previews higher priority cannot interrupt a final that has already started.

Some render farms save progress between frames so a scheduler can pause a final to process a preview. Without that, reserved capacity can protect short jobs.

## What you learned

Reserving workers protects previews from long renders. Lending idle capacity can cut waiting, but a worker already busy rendering may be unavailable when the next preview arrives.

## Review notes

Non-preemptive jobs can occupy a worker at the wrong time. Retain puzzle.
