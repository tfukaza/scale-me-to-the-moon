# Eclipse relay

Can a fleet that has enough total capacity still miss a live broadcast? After the run, explain where work waited and how sharing an idle encoder differs from widening the path to storage.

## Two cuts of the live show

You run the video floor at Umbra TV. Eight cameras on the Moon film the eclipse. The producer takes two live cuts, one as the shadow arrives and another as it leaves. Each needs 96 short clips. Each clip has 272 ms from the cut to reach storage. Missing one leaves a gap on air. Keep the hourly equipment bill within $324.

The feeds share a room in pairs. In the first room camera A sends 14 clips and B sends 10. In the next cut those counts swap. A clip waits in its own RabbitMQ queue. Follow one across a fiber into FFmpeg. Picking it up takes 4 ms, encoding takes 100 ms, and sending the output to that encoder’s S3 takes another 4 ms. A write occupies one upload lane for 12 ms. Only the saved clip counts. Each encoder can start another pickup while its last clip uploads.

## Where did the spare time go?

Watch the first cut. Does a growing queue always mean you need another encoder? Find an idle machine across the room. You can fit more FFmpeg units, or run a second input cable to the other queue in the same room. A worker takes local work first. When its own queue empties it can help the other camera. It still writes over its own output cable. A worker with no output loses its clip.

An encoder costs $6 an hour as soon as you plug it in. A subscription to the other camera costs $1 an hour, even if the worker never uses it. The broadcaster supplies all eight queues and eight stores with one upload lane each. A second lane on a store costs $4 an hour. Compare the instant the last encoder finishes with the instant its last clip is saved. Which machine needs help now?

## After the broadcast

Two workers can finish at the same instant and still wait in line for one upload lane. Pooling makes spare processors useful across feeds. The closer the fleet is to full utilization, the less room there is for a slow handoff. Check the cost of your way of handling both cuts.

## Model and ownership

Optional desktop stress lab, independent of campaign saves. Assumes the earlier queue, worker and storage exercises. The [video design exercise](https://www.youtube.com/watch?v=07BVxmVFDGY) motivates the workload. [RabbitMQ consumers](https://www.rabbitmq.com/docs/consumers) and the [AWS video workflow](https://docs.aws.amazon.com/solutions/latest/video-on-demand-on-aws/architecture-overview.html) inform the split between delivery, processing and stored outputs. Local-first scheduling, single-slot workers, numeric timings, upload lanes, prices and two preloaded batches are game assumptions. Each store represents the room's provisioned uploader and destination. Eight inputs and eight destinations stay installed. No claim about actual S3 limits or default broker fairness.

- Engine owns one event queue, broker admission and pickup, worker reservations, network time and contention for upload lanes. Reuse these with unrelated batch data.
- Application maps sockets to worker subscriptions and destinations. Emit real waiting, transit, service, failure and commit events. Measure unique on-time outputs and rent.
- Scenario supplies the camera loads, prices, service times, regional connections, starting equipment and promises. A reference layout is only a test fixture. Verify a cheaper shortfall, enough aggregate CPUs with poor sharing, a slow write path, excess spend and different passing allocations. Check each cut, replay, re-entry and demand held fixed.
