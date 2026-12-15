# 07 · The printed ticket

Six crews scan the same ticket for a kit. Which shelf can hand out five more clones after the first scan?

Rae replaces fins with a nozzle. The printed ticket still names the same location. Try leaving the old copy in place. A purge frees the slot but the next caller has to fetch the replacement.

Now the museum needs both kits. Compare clearing a shelf with giving each edition its own address. The museum has a budget of two origin reads for three scans. After an overwrite, which store still has the original fins?

Open **Order** to see the address on the empty pallet. Compare **Last save** and **Delivery**. When the update publishes at /1/v2, a purge can find nothing there even though the original copy at /1/v1 is still warm.

## Study notes

Use real cache entries, shared or edition keys and timed invalidation in PacketLine. The profile distinguishes a fixed address from a saved edition. [CloudFront invalidation and versioning](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Invalidation.html) discuss this choice. The simulated purge takes one hop.
