# Launch archive

[Play the six goals](http://localhost:5173/campaign?chapter=launch-archive) · [Earlier two-view recording](../recordings/launch-archive.mp4)

**Where can you return a receipt, and what work do you still owe?** At Northstar’s launch archive, a crew sends a rocket build to the pad. Your team makes a downloadable package, including a film of the finished model. Crews also need the blueprint. If a long build occupies Node.js, someone trying to check a drawing has to wait behind it.

## An order for the pad

Every second brings 24 blueprint requests and 36 downloads of two megabytes each. Eight builds arrive over 20 seconds. At least seven must be in S3 by close. Choose **Finish**, then **Orders ↓** beside the replay clock. Find the delayed blueprint for Model 67. Choose **Behind Model 265**. What is the processor doing while the reader waits? Open Node.js A to see the selected build’s stops. **Orders ↓** takes you back to the ticket. Choose **Back to Model 67** to return to the reader at the original time.

Try **+** on Node.js A, finish and compare the reader’s waiting time. Undo. For another approach, fit RabbitMQ and run fiber from Node.js A, or drag **Build** onto **RabbitMQ** in Orders. You can also select the two controls with taps or Enter. Try a run before adding slots at FFmpeg. Compare **Crew receipt** with **S3 saved**. The [amber ticket](../art/archive-claim.webp) means the queue took responsibility. The [rocket on the storage lift](../art/archive-master.webp) means the package can be copied.

You can build on the same CPU that serves the drawings. The crew waits through processing and the write to S3. More CPU time costs money. Would it be enough to keep the next drawing from waiting?

Or send the build to RabbitMQ. The crew gets a receipt when the queue accepts the order. What will take the order off that queue? Watch the same build again. Look for the pickup, then the write to S3. The receiver can sit idle on a disconnected route and still run up the bill.

## A receipt for every kit

Now each package needs three parts. The same dock takes 72 orders over 24 seconds in waves. A crew needs an answer in a second, and the package should be ready within ten seconds at the 95th percentile. Leave at most five promised builds unfinished. How much work is already waiting when the second wave arrives?

## Everyone wants model 0

One rocket makes the shortlist. Four in five lookups ask for its design. The archive now serves 120 blueprint reads and 180 package downloads per second on average. Try moving just the large files closer to crews. Did the PostgreSQL lookup move too? A CDN can answer a download before it reaches the app. A Redis hit saves a trip from the app to the database. A cold copy still has to come from somewhere.

## The launch count

The range adds 120 launch stamps per second on average. Most affect the same model. A direct update waits for the counter row and confirms once it changes. A stamp sent to Kafka can get a receipt earlier. How will the totals catch up? Find a counted batch and check the age of its oldest stamp. The range allows ten seconds.

In **Orders**, route **Stamp** to Kafka. Choose **First stamp**. At the vault, read the paper reel and the counter separately. Let the shift finish. What has the crew’s receipt guaranteed? Connect ClickHouse and choose **First batch**, then tap **Resume** on the vault. Watch the number in the press while fresh tickets arrive. When the head rises, which number changes? Use **Orders → Stops** to compare the commit with its later confirmation. At close, check the age of the oldest stamp still waiting. Does it need to be counted before the shift ends to meet the deadline?

## Two power cuts

After the run, use **Site A off** or **Site B off** in Orders to revisit the moment a site lost power. Look for which controls show **Offline**.

Site A loses power from 6 to 12 seconds. Site B follows from 16 to 22 seconds. Both apps use the same routes. Look at which app survives, where it finds a blueprint and how much work its remaining equipment can take. What happens if the only warm copy goes dark with the database?

## The final countdown

Crews order six builds per second until 29 seconds. A goes down from 8 to 14 seconds and B from 20 to 26. At 30 seconds every issued receipt must have a package. Check the slowest one percent of blueprint reads and downloads against 500 ms. The archive can spend $90,000 for 730 hours. Find the last promised build before renting more equipment. Which wait would a faster app remove? Which wait belongs to a worker?

## Author notes

The player patches each type of request to a handler, fits the downstream worker and shares that installation across demand, hot keys and power cuts. Orders and the machine controls edit the same physical ports on one platform. Existing factory stations and the media application own CPU reservation, Redis and CDN paths, RabbitMQ admission, worker slots, S3 writes, row locks, log consumption, failures and billing. Each instrument follows observed requests and completions. No route adds decorative service time. All targets still use the full factory measurements. The four traffic classes here are aggregate offers.

The [interview example](https://www.youtube.com/watch?v=xiDCPDa3rWE) suggests queue, worker, cache and failure follow-ups. [RabbitMQ’s acknowledgement guide](https://www.rabbitmq.com/docs/confirms) distinguishes a publisher confirmation from a consumer acknowledgement. The game gives the crew a reply after admission and measures the completed package separately. The [AWS video workflow](https://docs.aws.amazon.com/solutions/latest/video-on-demand-on-aws/architecture-overview.html) illustrates separate encoding, storage and delivery. The equipment mix, hourly rates, queue capacities and service times are game assumptions.

At seed 7143 the first inline app gives a blueprint p95 of 240 ms. Increasing its tier gives 105 ms and eight packages. Sending the same orders to RabbitMQ with no workers gives 58 ms and zero packages. Two worker slots give 58 ms and seven packages. Both passing examples cost $43.64 per hour.

Example carry run in port order (CDN, A, B, primary, replica, Redis, RabbitMQ, FFmpeg, Kafka, ClickHouse) uses `0100000000`, `0000001200`, `1100011200`, `1100011211`, `1120131211`, `1120131311`. The last change takes unfinished work from nine to zero at $84,125 per month. Grade every qualifying installation by the same limits.

## Playtest notes

All six goals passed in one browser session with the previous installation carried forward. In a separate first-goal run, dragging Build to RabbitMQ left eight jobs waiting. Undo restored the 240 ms blueprint result. Fitting two worker slots on the queue route brought seven packages home, and the installation survived a reload. In that replay model 736 left at 17,750 ms, got its receipt at 17,774 ms and reached S3 at 18,064 ms, rounded to the nearest millisecond. One more build was still encoding at close.

Orders shows average scheduled arrivals or the total for sparse orders. It tracks every offered build, including those still waiting at close. Reads, downloads and stamps use sampled trips. A ClickHouse batch has its own trace and can contain many stamps. Choosing a stop rewinds the same service floor. Replaying seed 7143, changing scenario names and socket labels, and tightening only the grading thresholds preserved the journal and example traces in all six goals.

The two clocks stay separate through the shift. At seed 7143, the second goal with two slots acknowledged Model 532 after 51 ms but was still encoding it at close. Four slots returned the same receipt in 51 ms and saved the package in 1,028 ms. The final goal preserves Model 982 across the four-to-six-slot repair. Replays match the submitted request, including its send time, parts and build ordinal. Model 982 appears twice. Follow offer 166 at 27,633 ms. At close S3 has 0.43 ms of booked work left. With six slots the same offer reaches storage in 903.07 ms. If a sampled request disappears after an edit, the inspector says so.

Whole-shift percentiles use successful replies from the entire finite workload. The final six-slot installation served 5,382 downloads at 227 ms p99. The two sites both lose power during this run. Seven orders fail before receiving a receipt. All 167 acknowledged builds reach storage. This distinction explains how the crew can meet its unfinished-work target while still recording failures.

A launch stamp is counted when the destination commits. Its confirmation travels back separately. The longest confirmed delay and the oldest uncommitted stamp across all logs both matter. Without any confirmed count there is no passing measurement. At 24 s, the working counter has committed 2,774 of 2,878 entries. The oldest of the remaining 104 has waited 884.96 ms and the longest confirmation took 1.01 s. A later batch cannot hide an earlier gap.
