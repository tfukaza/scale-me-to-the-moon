# The review room

**Junior Campaign** · Who can pick up the next nose cone?

[Open the first goal](http://localhost:5173/campaign?chapter=review-room&goal=1) · [Watch a full shift](../recordings/review-room.mp4) · [Inspect the model chambers](../art-service-review.md#the-model-chambers)

## The first preview

Kite Works is trying out a new finish on a rocket. Four complete kits go to Blender at opening. At 2 seconds the designer changes the nose cone and asks to see just that part. More edits arrive once a second. Blender takes half a second per part. Each final has twelve parts and ties up a slot for six seconds.

Follow the first cone. RabbitMQ sends its receipt promptly. Has Blender even started? The Node.js Filter chooses which Call stamps each job. With a shared queue a priority stamp helps when a slot opens. It cannot interrupt a running final.

Three slots cost $29 per hour. Each extra slot costs $6. You have $35. You can split the queue and assign some slots on Blender B to priority jobs. Blender A takes normal work. If either team runs out of work, decide whether it can help the other. Return all 28 receipts, finish all four finals by 20 seconds and deliver at least 95% of previews within 1.5 seconds each.

## The whole team checks

Everyone wants to see a different finish. From 14 to 17 seconds the team sends five previews each second. There are now 40 receipts to return. The other promises stay the same. Find a worker with no jobs left when the cones start piling up. Would you change what it can pick up, or rent another slot?

## An early review

Move the same rush to 6 through 9 seconds. Watch the worker that helped last time. Does it have another full kit waiting? Meet the same targets. A rented slot joins B when the queues are separate.

## One last final

Five full kits arrive together. No one asks for a cone until 7 seconds. The rush lasts from 11 to 14 seconds. Return 41 receipts, deliver every final by 20 seconds and keep the same preview promise on $29 per hour. Which work could a reserved slot finish before the first cone arrives?

## Read the floor

A wire cage is a request. Follow the little brass edge on the pallet. A check means the customer received the queue ticket. Tap the name to hear from that customer. At Blender a moving light crosses the model while the slot is busy. The solid model on mint pins is the last finished print. The bed can take another job.

Use **Reserve** at RabbitMQ to divide the existing slots between queues. Each worker tries its own queue first. **Idle** sets what it can do when that queue empties. A warm light means it is helping right now. **Rent** adds paid capacity to B. **Return** releases a rental.

## Author notes

This installation combines the producer from Launch replays with the existing render workload. The scenario supplies the jobs, prices, deadlines and starting layout. The application submits the original kit through the selected Call. Its stamp controls dispatch while its parts determine the rendering cost and the customer's deadline. The shared engine schedules the roof, broker and workers.

[Celery's routing guide](https://docs.celeryq.dev/en/stable/userguide/routing.html) illustrates workers consuming one or several queues. [RabbitMQ priority queues](https://www.rabbitmq.com/docs/priority) distinguish priority among waiting messages from jobs already delivered. Here the shop explicitly routes the two stamps to separate queues when slots are reserved. Each idle slot checks its own queue before helping. Those policies, prices and fixed rendering times are exercise assumptions.

## Playtest evidence

The first cone got its receipt 25.25 ms after submission. The render took 4,538 ms, including 4,038 ms before service. The opening design delivered 79.2% on time. Giving only previews priority raised that to 83.3%. Splitting one slot onto B then delivered 100%. No single socket change cleared the opening.

The late rush brought that design down to 47.2%. Letting A help B lifted it to 100%. Renting a slot instead also worked and covered the early rush. With just the original three slots and help from A the early rush reached 58.3%. For the last goal, dropping the rental alone delivered 88.9%. Letting B help A as well reached 100%. Sharing all the slots also worked.

Across all 36 staffing combinations, sorting previews into the priority lane preserved the original winning combinations on every goal. Sorting finals into that lane also worked with a different allocation. Changing the names or targets preserved the job journal. Seeds 17 and 7112 produced the same results. Fresh browser playthroughs at 1280×760 and 390×844 carried the roof and staffing through all four goals and a reload.

| Follow this order | What changes when the player edits the installation |
| --- | --- |
| Mina, preview 5 | Sent at 2,000 ms, queued at 2,014.25, acknowledged at 2,025.25. The promise expires at 3,500. The broker releases the cone at 6,034. It reaches A2 at 6,038 and finishes at 6,538. Reserving B for cones lets the first one skip this wait. |
| Eli, preview 21 | Alone, B finishes at 16,534.25 ms, 234.25 ms late. Enable A to help and the same job runs on A2 from 14,818.25 to 15,318.25. |
| Nora, preview 13 | Both slots on A are still rendering full kits. The extra B slot cuts the broker wait from 1,216 to 208 ms. Nora gets her print at 7,526.25. |
| Paz, preview 19 | After returning the rental, the preview misses by 42.25 ms. Let B help at opening. It renders a final from 44.25 to 6,044.25 ms, before the first cone arrives at 7,000. Preview 19 finishes at 13,550 on A2. |

An independent run gave the priority stamp to finals, reserved two B slots and let B help A in the later rush. It also passed all four goals after renting for the early rush and returning that slot for the last shift. A priority stamp chooses a route. The kit itself determines the processing time.
