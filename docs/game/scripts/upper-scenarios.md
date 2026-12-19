# Senior and Staff interviews at the rocket works

Keep the installation that passed the last test. Each new question gives the same crew another shift to measure. The machines and policies carry forward. The orders and the clock start fresh.

## Senior · Launch archive

Can a crew trust a build receipt? A crew brings a rocket design to the archive. Another wants its blueprint row and the two-megabyte package they can take to the pad. With 24 blueprint reads and 36 downloads per second, can the archive still finish seven of eight builds by 20 s? Watch a blueprint reader behind a long build. A larger app or a second site could free that reader. Check how much of the hourly budget remains for transfers.

The crews return with 72 three-part orders in 24 s. They need a receipt in a second and expect the finished package within ten. Follow one order from intake to storage. An inline build holds the app. Queuing lets the crew leave earlier, but someone must drain that queue. Count unfinished builds at close.

Now four in five readers want model 0. Compare the trips a blueprint row makes with the trips a finished package makes. Which trip disappears when you put a copy nearby? Then the range starts sending 120 launch stamps per second, many for that same model. One counter can make writers take turns. A log buys time, but the range needs the actual count within ten seconds.

First A and then B lose their apps, database and local copies. Trace the surviving route all the way to the data. For countdown, raise intake to six builds a second until 29 s. By 30 s every receipt needs a finished package. Check the slowest one percent of reads and a 730-hour bill. Explain which work you removed, which you moved and who still waited.

## Senior · Launch screenings

Can the projection crew open on time? Six launch film masters reach RabbitMQ at 1 s. Each occupies a GPU for 4.5 s. Inspect the first missing master. Was the Pod eligible for a slot? Did a Spot interruption between 5 and 8 s return the job midway? Try changing parallelism and count finished masters by 18 s.

Visitors now request blueprints while the crew exports four two-part kits at 1, 6, 11 and 16 s. Keep a log of 3,350 replies. Compare an agent beside each web Pod with one on the host. Who loses space when a worker starts?

The next screening needs those same four kits in pairs at 2, 4, 14 and 16 s. Predict how many workers wake after the last pair arrives. Inspect the oldest kit left at 20 s. Finally the lease drops to seven credits and the Spot interruption moves to 6–9 s. Where is the first set of masters when the host disappears? Explain why timing can change the cheapest safe purchase.

## Senior · Mission relay

Which part of a blueprint lookup survives a cut? Start at 70 reads/s. West loses its public fiber, then East loses its own. Follow a crew holding an old address as the route changes. Compare another DNS lookup with waiting for that address to expire.

Double the load and add ten more reads each second. A whole region goes dark. Even a correct address can lead to a queue that misses 200 ms. Measure the surviving entrance alone.

Both entrances now need the edition held in East. The private link fails for one second. Trace a West request out and back, including queue time on both ends. A charged crossing may still time out. When launch traffic reaches 200 reads/s, compare spending on a third entrance Pod with spending on the edition service. Fit both paths into eleven credits. Explain which part of the lookup every successful request shares.

## Staff · Control room

Can a crew safely leave a review running? Each shift brings three waves of work. A three-part review has to gather the cone, nozzle and tank checks, use a tool and publish. An urgent capsule dispute and two routine fin requests arrive behind it. Predict which customer waits if you run all checks together. Compare local answers, shared workers and a separate urgent route. Count tokens as well as time.

Three observers start following each request. Hand out a usable ID in 155 ms and let each crew see the saved result within 350 ms. Watch a poll reach the service before its record exists. More frequent polls can also delay the next submission.

Then two reviews compete with each capsule and six observers follow every job. A fourth simultaneous model call triggers a retry. Protect urgent support while containing provider load. Finally workers fail during a tank check and during tool use. Follow one job back through the queue. Which completed checks does its replacement know about? Explain how to recover within 950 ms without repeating them.

## Staff · Flight computer

Can a crew ask about a cone while the computer is writing a long tank report? A cone is a 24-token chat. Each tank in a summary represents 20 output tokens. Follow a five-tank summary and the three chats right behind it. Compare the first visible word with the time the slot becomes free.

The largest GPU loses a slot. Three nine-tank reports arrive ahead of the first chat. Protect seven chats and finish all five reports. Does reserving a separate queue help when the remaining slots fill?

Repair the GPU. Every two seconds two reports arrive just before two chats, three times. The lease drops to $23/hour and answers must finish within 1.8 s at p95. Try pooling the work again. For liftoff the waves come every second and the largest GPU loses a slot again. You have $38/hour. Compare an isolated queue with an extra route to spare slots. A running report still holds its slot to the end. Explain why the same first-token target can require different rules for sharing.

## Staff · Fleet contract

What would you sign before the launch manifest is final? Two Pods on a host together supply one cone lot per hour. Demand grows from four to twelve lots/h, with eight days at sixteen from day 91. Rent ahead or wait for demand. Follow the first short hour through six hours of boot and one of Pod startup. Keep 99.8% supplied over 180 days.

Finance cuts the bill to 8,500 credits and one purchased host fails on days 130–132. Compare buying machines with buying discounted hours. Which one can deliver a lot? Then price one policy against three forecasts. Peaks reach 12, 16 or 18 lots/h. The bill is averaged. Every forecast must meet the service and shortage promises.

The warehouse wins a year of tank orders. Demand rises from five to fourteen lots/h and falls to six. Hardware arrives on day 30 and one host fails on days 152–154. Each active rental equivalent adds two transfer credits/day. Include the remaining balance of any renewed term in the 12,600-credit offer. Explain which hours were worth committing to before you knew how demand would fall.

## Design and verification notes

The shared engine still owns clocks, failures, placement, queues and costs. The existing archive, infrastructure, agent, inference and calendar applications interpret the orders. Only scenario profiles change. They supply the same socket set across each interview, including all eight warehouse controls, and vary records, arrivals, outages and grading. The final warehouse measurement starts a fresh year. Earlier contracts are policy choices carried into that measurement.

The [video system design interview](https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube) and [inference prompt](https://www.hellointerview.com/community/questions/llm-inference-system/cmmclzsc301v507adlk1botm4) informed the questions. Compare first-token and completion observations with [vLLM request metrics](https://docs.vllm.ai/en/v0.32.0/features/per_request_metrics/). The two answer shapes, GPU times and slot losses are game assumptions.

The farm separates [eligibility](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/) from [scheduled starts](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/). Seconds stand in for a production schedule. [DNS caching](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-dns.html) motivates the relay. The game omits resolver cost. The control room combines [asynchronous reply](https://learn.microsoft.com/en-us/azure/architecture/patterns/async-request-reply) and [broker acknowledgements](https://www.rabbitmq.com/docs/confirms). [Savings commitments](https://docs.aws.amazon.com/savingsplans/latest/userguide/what-is-savings-plans.html) motivate coverage. Prices, units, contract terms and budgets are fictional.

Replay seed 7143. For each new demand, try the preceding design first. With five app slots, a five-second worker and host logging, paired exports leave one kit behind. Adding the resident worker preserves the ten completions but costs 7.7 credits under the last cap. In the relay, adding only an edition Pod at 200 reads/s still leaves the East entrance overloaded. In the fleet, the six-host forecast plan costs 13,125.83 credits for the year. A seven-host plan costs 12,441.42 before automatic renewal and 14,199.42 with it. Accept any design meeting the measured promises.

### Playtest

Replayed all 26 reference builds on seeds 7143 and 4919. At 7143 the starting positions and each preceding reference build missed at least one new promise. Alternative winning designs may anticipate a later demand.

In a fresh Chromium session at 1366 × 900, a zero-second TTL delivered 99.9% on time. Advancing preserved the setting and reduced service to 67.61% under the next workload. The projection crew carried a resident export worker into the final screening and passed after changing the render lease. A two-slot GPU served twelve orders and then only eight after the slot failure. Order 9 was due to finish at 13,956 ms, past the 12 s close. The warehouse exposed all eight controls and billed 12,441.42 credits for the winning year.

At 390 × 844, changing the queue filters, setting four and two GPU slots and connecting RabbitMQ B to GPU A delivered all twelve answers. Chat first tokens took 502 ms and completion took 1,712 ms at p95. The same slots with isolated queues reached 232 ms and 3,033 ms in replay. More scrolling revealed the lower machines. The control room recovered all fifteen jobs after enabling retries, completion acknowledgements and saved checks. Six FFmpeg slots closed the archive with zero unfinished builds and an $84,125 bill.
