# Where did the data go?

*Junior practice · Two goals*

[Play the rocket kit](http://localhost:5173/campaign?chapter=recover-data&goal=1) · [Watch both goals](../recordings/mounted-disk.mp4) · [See the same workload at a ticket desk](http://localhost:5173/preview/pallet-works?chapter=recover-data&goal=1)

The crew has a save receipt for package 17. They want their capsule and solar array back. When the database goes down, can you tell whether the record still exists?

## Goal 1 · Find package 17

Save at 2 s. The PostgreSQL container crashes at 4 s and restarts in the same Pod. The crew reads at 6 s. Maintenance replaces the entire Pod at 7 s and the crew reads again at 10 s.

Watch the small copper stack on H1. Does it stay when the Pod number changes? Pause on the missed read. Fit the volume on the empty bed and compare the same instant. Follow the stack before checking the crew’s reply.

## Goal 2 · Find the disk

Keep your storage choice. H2 joins the floor in zone B. H1 loses power at 5 s and the crew reads at 8 s. Which machine has power? Which one can reach the saved data? Tap H2 or its breaker to change its zone.

Try putting the spare in A and taking away the volume. You can have a healthy writer with an empty disk. Switch the volume back on and follow the blue cable to see who actually returns the parts.

## What the machines mean

The scheduler assigns a Pod to a host over the green lead. The blue cables carry crew traffic to the serving host. The copper cable shows which host has mounted the volume. It disappears when the volume detaches. A check at the dock acknowledges a write. Only a successful read brings back both parts.

Local storage here represents a temporary **Pod volume**. It survives a container restart within that Pod. The number on the rack identifies one Pod instance, so a replacement gets a new number even when the StatefulSet keeps the writer’s logical identity. A persistent volume belongs to the zone where it was first attached. This exercise cuts power to one host. A zone outage would take both same-zone hosts down together.

## Review notes

| Equipment | Measured result |
| --- | --- |
| Local, H1 | At 2,037.33 ms the row commits. The save receipt arrives at 2,041.33 ms. The first read succeeds. The replacement starts empty and the second read times out at 10,900 ms. |
| Volume, H1 | Both reads succeed. The stack stays on the floor when Pod 4 replaces Pod 1. |
| Volume in A, H2 in B | The row is still present but no writer can mount it. No database read starts. The crew times out at 8,900 ms. |
| Local, H2 in A | The new writer accepts the read and finds no matching row. Same timeout, different cause. |
| Volume in A, H2 in A | H2 mounts the volume at 5 s. Its writer becomes ready at 6 s and both parts arrive at 8,041.33 ms. |

The ticket desk saves Nia’s seat 17 under the same storage rules. The follow-up measures the installation again from time zero. Each run saves its own record.
