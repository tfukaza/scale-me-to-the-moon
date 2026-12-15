# Premiere Night • Launch footage

Eight launch films arrive. Each needs a one-part preview by 6 s and a four-part HD package by 40 s. Every FFmpeg slot costs $8/hr with $24/hr available. Only one part fits through a slot per second. Where can a short preview wait behind long HD work?

A free slot can start a different job, but a running encode holds its slot. Compare more slots on one worker with two workers. Giving short jobs first pick costs no rent. Count both renditions before declaring victory.

## The uplink goes dark

Films 1 and 3 arrive at 0 s. Public fiber fails at 2 s and film 2 tries to arrive at 3 s. Get both accepted HD packages into private S3 by 6 s. Follow each package from its producing worker. What was finished locally, what reached the bucket, and which film never entered RabbitMQ?

A private connection carries completed files while public intake is down. Another encoder can help a queue, but cannot submit a missing upload.

## Model notes

The [original campaign](premiere.md) compares capacity, scheduling and reachability. The profile supplies one- and four-piece payloads and output orders. The application checks worker output, then separately clones the keyed contents at the destination. The shared queue and worker slots run the same operations as dispatch. Piece count models job duration. Private connectivity is an installed route, as in the [S3 gateway endpoint example](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html). These exercises omit file sizes and upload bandwidth.

## Playtest • 14 December

In a fresh 390 × 844 touch browser, adding a slot on A and preferring previews raised timely previews from two to eight for $16/hr. On the outage desk, one slot each on A and B finished both encodes. Adding a private output from A, then B, moved published packages from zero to one to two. A controlled replay with two slots on A needed only A’s output. Both packages reached shared storage at 4,004 ms. The third upload failed before admission at 3,000 ms. Removing one HD piece in a test reduced its processing to 3 s and failed the content check.

A single encoding slot still working at the six-second deadline leaves an empty shipment. Check its remaining work before blaming the public outage. An idle private route cannot rescue an unfinished file.

With one slot on each encoder, keep the private route only on A. Open film 3’s **Local copy** to see all four parts on B at 4,000 ms. Compare **Blocked** and the empty tray. Add B’s link to see **Stored** at 4,004 ms. Put both slots on A and try the first wiring again. Which machines now need a route? In **Receipts**, follow the failed upload of film 2. Its four parts never arrived at RabbitMQ.
