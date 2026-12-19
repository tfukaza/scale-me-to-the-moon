# Junior campaign scripts

These five installations and [Assembly shift](assembly-shift.md) make up Junior. A new goal replays a different shift with the same controls and the player's last design. The shift starts from its own orders and clock. Each team supplies the working connections. Selecting a goal directly gives the player a plausible design to test.

## The launch uplink

[Read the current script and playtest notes](launch-uplink.md).

## The review room

[Read the current script and playtest notes](review-room.md).

## Two launch sites

[Read the current script and playtest notes](two-launch-sites.md).

## The fifth disk

[Move the four boundaries and test the cutover](fifth-disk.md). Follow one edited blueprint through the copy, replay and first pickup on the new disk.

## Launch control

**How many copies of Sky can answer right now?** You run Nova’s blueprint service. Crews ask for Sky by name. Each Node.js copy carries the same read-only drawing, Sky v1 with a nose cone, fins and a nozzle. Kubernetes places each copy in a Pod that fits one host slot. The Pod takes one second to start. Both hosts hold two slots. H1 belongs to Nova. H2 is a rental. Across six shifts, keep enough readers ready to return the right parts within 200 ms.

1. **The first shift.** From 2 to 15 s, 150 crews a second request Sky. A ready Pod can serve about 88 reads a second. Compare requested and ready Pods before paying for a second host. Keep 99% on time within 1.40 credits.
2. **H1 loses power.** Traffic falls to 80 reads a second, but H1 goes dark at 6 s. Power returns at 12 s and boot takes eight more. Check the other host at 6 s. One surviving copy can matter more than several assigned to H1. Allow 3.90 credits.
3. **One power supply.** Now the whole of zone A fails at 6 s, including H1. The crews send 160 reads a second. Where can replacements start? Protect 99% of reads for the same 3.90 credits.
4. **Launch window.** Power is stable. Between 8 and 16 s traffic rises from 40 to 320 reads a second. A cold H2 costs rent during three seconds of boot. Check the time of the first missed read and the last second paid for. Keep 99% on time for 3.40 credits.
5. **Two countdowns.** Two five-second rehearsals draw 140 reads a second before four-second peaks of 320. The first rehearsal starts at 4 s, the next at 28 s. In between, traffic falls to 40. Nova can spend 7 credits over 43 s. Aim for 96%. The Pod controller can request copies based on the previous second's demand. The host controller can rent a machine when those copies need space. Which one moves first? Check the bill during the quiet stretch.
6. **Final clearance.** From 6 to 11 s zone A loses power again. H1 needs eight seconds to boot after the outage. Traffic rises from 40 to 160 at 6 s and jumps to 320 at 20 s for four seconds. Keep 99% on time within 5.60 credits. Trace a read just after the power cut and another during the peak. A spare host helps only when it has power, room and enough time to start the right copies.

A rental that sits empty between launches costs money. A crew waiting for the next machine to start pays in missed reads. The time to prepare depends on the warning the team gets and what will still work when the rush arrives.

### Launch control on one platform

[Play the first shift](http://localhost:5173/campaign?chapter=launch-control&goal=1) · [Earlier six-shift recording with the separate Pod deck](../recordings/launch-control.mp4)

**Which read had to wait?** With one Pod, watch read 40 after Finish. H1 refuses it when it reaches the host, 4 ms after dispatch. The reader has no room to finish that request inside 200 ms. Step back to read 39. It waited 178.48 ms, used 11.36 ms of CPU and spent 8 ms on the two cable trips. The crew just made the deadline. Return to read 40 and drag the Node.js stamps to two copies. At the same 2,264 ms instant, a second reader is working on it. Replay that read to compare the refusal with a 19.36 ms round trip.

**What starts first?** In [the power cut](http://localhost:5173/campaign?chapter=launch-control&goal=2), finish with both Pods on H1 and H2 on demand. Tap the 6 s traffic bar. Read 321 has no ready Pod. Inspect a slot on H2 and choose **Next change** twice. The host boots from 6 to 9 s. Its Pods start from 9 to 10 s. The missed read stays selected. Only choosing a new read switches crews. The first read to reach slot 1 is #641 at 10,004 ms. Recovery came too late for #321.

**Which cable carries Sky?** Return to the first miss. Pack fills a host first. Spread distributes copies across ready hosts. Try each with a warm H2. With a ready copy on H2 at 6 s, read 321 reaches it at 6,004 ms. Processing ends at 6,015.36 ms. The crew receives Sky at 6,019.36 ms. The controller places the Pods. The crew exchanges data directly with the chosen host. At the next outage, try H2’s power plug. What happens to two warm hosts on a shared supply?

**Rent space for the peaks.** Tap a bar for the demand at that instant. Choose Timer and drag the tabs to set H2’s rental window. The strip below records time spent starting or online. Compare H2’s price with the full bill at Finish. Follow load changes how many Pods the controller requests. On demand rents a host when those copies need space. The Node.js and host labels open larger controls for the same decisions, including individual slot inspection.

| Shift | Carried design or starter | Experiment that cleared it |
| --- | --- | --- |
| First shift | One Pod served 59.49% on time | Two base Pods served 100% |
| H1 loses power | Two Pods served 69.13%. Spread alone gave the same result with H2 idle | Spread with a warm H2 served 100%. Pack with three base Pods and a warm H2 served 99.90% |
| One power supply | Both hosts on A served 30.67%. Moving H2 to B reached 97.21% | Four base Pods and H2 on B reached 99.95% |
| Launch window | Keeping H2 warm cost 4.60 credits | Rent from 4 to 16 s for 3.32 credits |
| Two countdowns | The same timer served 88.74% | Two base Pods, Follow load up to four and an on-demand H2 served 97.23% |
| Final clearance | The automatic lease served 81.02%. Four base Pods pushed rent and purchase to 5.68 credits | Keep four and rent H2 from 1 to 26 s for 5.52 credits |

## Design and verification notes

The existing engine owns request, queue, copy, scheduling and billing time. The application profiles stay in kit-path, junior-line and junior-fleet. This scenario layer selects their orders, typed socket sets, incidents and promises. The design introduces no new resource behavior. The first four boards keep four to six existing controls each. Launch control combines the existing placement and rental decisions on one two-by-two cluster. The two machines make spreading by host sufficient as a placement option. H2's power supply is independent.

- [Google SRE on overload](https://sre.google/sre-book/addressing-cascading-failures/) motivated separate queue and service limits. The board uses finite racks with fixed service times. [RabbitMQ on priority and consumer behavior](https://www.rabbitmq.com/docs/priority) explains why already delivered work can delay a new priority job. Lane reservations here belong to the application.
- [PostgreSQL synchronous replication](https://www.postgresql.org/docs/current/warm-standby.html) distinguishes waiting for replay from a local commit. [AWS on leader election](https://aws.amazon.com/builders-library/leader-election-in-distributed-systems/) informed the separate lease check. The 60 ms expiry is a game assumption.
- [Cassandra on rings and virtual nodes](https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html) and [AWS DMS validation](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Validating.html) motivated separating ownership from safe cutover. The single-copy ring, replay deadlines and exact transfer quotas belong to this board.
- The burst follow-up in [Hello Interview's ticket-site exercise](https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster) suggested the two launch windows. Kubernetes describes [Pods](https://kubernetes.io/docs/concepts/workloads/pods/), [placement across failure domains](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/), [horizontal scaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/) and [node provisioning](https://kubernetes.io/docs/concepts/cluster-administration/node-autoscaling/). The one-second sample, 66 reads per requested Pod, slot limits, boot delays, immediate failure detection, fixed rates and credits are this simulator's model.

The five installations in this script have 22 measured goals. The example builds passed at seeds 7143 and 4919. Carrying each example forward without another edit misses at least one promise on all 17 transitions. Alternative builds can still win. Both shared slots and lending in both directions clear the late review on $29/hr.

A 4–16 s rental still loses two reads at shutdown. [Read 2,800](../art/reader-lease.webp) is on the wire when the lease ends. Read 2,799 has already started on H2. The later request reports failure first. This is a useful passing build to inspect because the crews accept 99%, and those two crews still see a real failure. The automatic lease in Two countdowns charges for 5–23 s and 29–43 s. That is 32 seconds on H2, or 5.12 of the 6.98 credits spent.
