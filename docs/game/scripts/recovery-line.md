# Recovery line

*Junior Campaign*

Luna Rescue keeps capsule and solar array drawings for the emergency fleet. Pilots save a kit once and ask for copies before they fly. A green check means the yard saved the drawing. Only the parts coming back can answer a pickup.

## Two interruptions

Save kit 17 on H1. At 4 seconds the PostgreSQL process crashes. The same Pod starts it again. A pilot asks for the drawing at 6 seconds. Maintenance replaces the Pod at 7 seconds and the pilot asks again at 10. Can you find the copper stack both times?

## A powered spare

Now the whole host loses power at 5 seconds. A second host is available to rent. One pilot needs kit 17 at 8 seconds. Will H2 be running, will the Pod fit and can the host mount the disk? Watch what stays on the platform when H1 goes dark.

## The missing save

The same power cut hits just before sixteen pilots ask for kit 17. At the back of that line, the rescue launch submits kit 18. At 10 seconds it needs the new drawing. The crew that called last could be missing a save even if every earlier pilot got a copy.

Where did the unserved request stop? Would giving the writer more room help? A bigger writer is still one Pod, with one disk. Watch the intake and compare the same rush again.

## Pay by the second

The rescue team keeps every pickup but cuts the budget. H2 charges during boot and while idle. Its cold start takes three seconds. Allow one more second for the replacement Pod. When should the yard start paying for H2? Try an early and a late rental against the very same arrivals.

## Author review

The new decision builds on [the two recovery exercises](recover-data.md). Emergency orders, pickup times, power loss and rental limits are profile data. Keep the earlier workshop available with its smaller control set. Keep every Campaign control across follow-ups. The second host and its controls appear when the contract supplies it.

The blue cable carries actual ticket and reply traffic. The green lead schedules a writer. The copper lead follows a disk attachment. The physical queue belongs to the host that received the request. Count a refusal only after the arrival and a successful pickup only after the client receives its parts. Never manufacture a reply on an empty line.

Compare the same kit at three failures. A local replacement has an empty disk. A writer that cannot mount its disk never accepts the read. A ready writer can refuse an edit when the connection pool fills. Any installation that meets the promises passes, including a player who planned the lease early.

### What to look for on the deck

The scheduler sets the size of one writer. Follow the empty socket on H1 when switching from one slot to two. A second blade adds two CPU lanes. The original blade still owns the only drive or coupling. When H2 takes over, watch the same reservation start on that rack. The two small pistons rise separately when the extra lanes take calls.

At 7,004 ms in the third shift, check the queue on H2. A pilot can have a place in line without a connection yet. The missing save has neither. Compare that instant after resizing the writer, then follow kit 18 to the volume and the pickup at 10 s. The timer by H2 buys time to start that same Pod. Compare the resulting pickup count and bill against the warm spare.

### Model and sources

The application uses the shared cluster controller, PostgreSQL processor, connection pool and measured storage visits. The scenario supplies the kits, placement choices, deadlines, traffic, outages and budget. The crew’s read tests the returned contents. A request accepted into a queue has earned no credit yet.

[Kubernetes volume lifetimes](https://kubernetes.io/docs/concepts/storage/volumes/) explain how a Pod volume such as `emptyDir` survives container restarts and disappears with its Pod. [Storage topology](https://kubernetes.io/docs/reference/kubernetes-api/storage/storage-class-v1/) informed the exercise’s single-zone volume. [Hello Interview’s database scaling example](https://www.hellointerview.com/learn/system-design/in-the-wild/meta-zgateway-zippydb) separates connection reuse from the database work behind it. The game models a bounded connection wait, two CPU lanes per slot, one writer and a three-second cold host start. These are teaching assumptions for this workload.

### Carry playtest

| Shift | Earlier build | Change on the floor | Result |
| --- | --- | --- | --- |
| Two interruptions | Local storage returns 1/2 pickups | Fit the volume | 2/2 for 1.48 credits |
| A powered spare | Warm H2 in B cannot mount the volume in A | Move H2 to A | 1/1 for 3.40 credits |
| The missing save | One slot returns 16/17 | Switch the scheduler to two slots | 17/17 for 3.40 credits |
| Pay by the second | The warm host exceeds the 3.10 credit budget | Start H2 at 2 or 3 seconds | 17/17 for 3.08 or 2.92 credits |

In the third shift, press Finish and follow **See 7004 ms** from the failed pickup to the earlier save. H2 has two busy lanes and fourteen calls queued. Six of those fourteen are waiting for connections. The save for kit 18 would wait longer than 100 ms for a connection, so the host refuses it. The client times out at 7,900 ms. Its later lookup finds an empty slot at 10,037.33 ms.

At the same stop, switch to two slots. Four lanes work and thirteen calls queue, including the save. Kit 18 enters service at 7,140.67 ms, commits at 7,184 ms and earns a receipt at 7,188 ms. The crew gets its parts at 10,041.33 ms. Undo the edit to see the refusal again.

The fourth shift rewards timing. A 1 s start serves everyone for 3.24 credits. A 4 s start costs only 2.76 credits but delivers 0/17. H2 finishes booting at 7 s and the new Pod still needs its own second. That same late rental worked for the single 8 s pickup in the second shift.

Verified the four goals in sequence into Launch archive at 1366×768 with reduced motion, at 390×844 and 320×568 with 2.625 device pixels per CSS pixel, and in 812×375 landscape. Checked touch and mouse edits, scrubbing across admission and commit, Undo, and restoring the rental after a reload.
